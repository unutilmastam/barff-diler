import {
  agentConfigSchema,
  authTokenResponseSchema,
  catalogListSchema,
  firstDeliveryDay,
  meTelegramLinkSchema,
  meTelegramSchema,
  notificationListSchema,
  orderDetailSchema,
  shopListSchema,
  telegramGroupCodeSchema,
  telegramStatusSchema,
  type AgentConfig,
  type CatalogProduct,
  type OrderCreate,
  type OrderDetail,
} from '@barff/shared';
import { and, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { createECDH, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_STAFF } from '../../db/seed-data';
import { TelegramError, type TelegramCall } from '../../lib/telegram-api';
import { ulid } from '../../lib/ulid';
import { generateVapidKeys } from '../../lib/web-push';
import { runNotifyReminders } from './reports';

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const AGENT1 = phone('agent1');
const ADMIN = phone('admin');
const WAREHOUSE = phone('warehouse');
const COURIER1 = phone('courier1');

const TOKEN = '123456789:AAH-bot-token-for-tests-abcdefghijklmnop';
const CHAT_AGENT = 5001;
const CHAT_ADMIN = 5002;
const CHAT_COURIER = 5003;
const CHAT_GROUP = -1001;
const CRON_KEY = 'cron-key-for-tests-1234';

interface Call {
  method: string;
  params: Record<string, unknown>;
}

describe.skipIf(!url)('Bildirishnomalar va Telegram bot (B16, MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  const tokens = new Map<string, string>();
  const calls: Call[] = [];
  /** chat_id → keyingi sendMessage xatosi. */
  const failNext = new Map<number, TelegramError>();
  let webhookSecret = '';
  let msgId = 100;
  let updateId = 1;
  let cfg: AgentConfig;
  let shopId = '';
  let products: CatalogProduct[] = [];
  let delivery = '';
  const pushCalls: { url: string; status: number }[] = [];
  let pushStatus = 201;

  const fakeTelegram: TelegramCall = <T>(
    token: string,
    method: string,
    params: Record<string, unknown> = {},
  ) => {
    calls.push({ method, params });
    if (token !== TOKEN) return Promise.reject(new TelegramError(401, 'Unauthorized'));
    if (method === 'getMe')
      return Promise.resolve({ id: 777, username: 'barff_test_bot', first_name: 'BARFF' } as T);
    if (method === 'setWebhook') {
      webhookSecret = String(params.secret_token);
      return Promise.resolve(true as T);
    }
    if (method === 'sendMessage') {
      const chat = Number(params.chat_id);
      const err = failNext.get(chat);
      if (err) {
        failNext.delete(chat);
        return Promise.reject(err);
      }
      msgId += 1;
      return Promise.resolve({ message_id: msgId } as T);
    }
    return Promise.resolve(true as T);
  };

  const token = async (p: string) => {
    const cached = tokens.get(p);
    if (cached) return cached;
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone: p, password: DEFAULT_SEED_PASSWORD },
    });
    expect(res.statusCode, res.body).toBe(200);
    const t = authTokenResponseSchema.parse(res.json()).accessToken;
    tokens.set(p, t);
    return t;
  };

  const as = async (
    p: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    payload?: Record<string, unknown>,
    headers: Record<string, string> = {},
  ) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${await token(p)}`, ...headers },
      ...(payload === undefined ? {} : { payload }),
    });

  const webhook = (update: Record<string, unknown>, secret = webhookSecret) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/telegram/webhook',
      headers: { 'x-telegram-bot-api-secret-token': secret },
      payload: { update_id: updateId++, ...update },
    });

  const privateMsg = (chatId: number, text: string) =>
    webhook({
      message: {
        message_id: 1,
        chat: { id: chatId, type: 'private' },
        from: { id: chatId, first_name: 'T', username: `u${String(chatId)}` },
        text,
      },
    });

  const press = (fromId: number, data: string, chatId = fromId, messageId = 1) =>
    webhook({
      callback_query: {
        id: `cb${String(updateId)}`,
        from: { id: fromId, first_name: 'T' },
        message: { message_id: messageId, chat: { id: chatId, type: 'private' }, text: 'x' },
        data,
      },
    });

  const lastAnswer = () =>
    [...calls].reverse().find((c) => c.method === 'answerCallbackQuery')?.params.text;

  const linkUser = async (p: string, chatId: number) => {
    const res = await as(p, 'POST', '/me/telegram/link');
    expect(res.statusCode, res.body).toBe(200);
    const link = meTelegramLinkSchema.parse(res.json());
    const code = link.url.split('start=')[1] ?? '';
    expect((await privateMsg(chatId, `/start ${code}`)).statusCode).toBe(200);
    return code;
  };

  const pid = (i: number) => products[i]?.id ?? '';
  const enough = (i: number) => Math.ceil(600_000 / (products[i]?.packPrice ?? 1));

  const newOrder = async (): Promise<OrderDetail> => {
    const res = await as(AGENT1, 'POST', '/orders', {
      clientId: ulid(),
      shopId,
      items: [{ productId: pid(0), qtyPacks: enough(0) }],
      deliveryDate: delivery,
      deliverySlot: cfg.deliverySlots[0] ?? '09:00-12:00',
      paymentMethod: 'CASH',
    } satisfies OrderCreate);
    expect(res.statusCode, res.body).toBe(201);
    return orderDetailSchema.parse(res.json());
  };

  const statusOf = async (id: string) => {
    const [o] = await database.db
      .select({ st: s.orders.status, v: s.orders.version })
      .from(s.orders)
      .where(eq(s.orders.publicId, id));
    return o ?? { st: null, v: 0 };
  };

  /** Chatga oxirgi navbatdagi xabarning callback tugmalari. */
  const buttonsFor = async (chatId: number) => {
    const [row] = await database.db
      .select({ markup: s.telegramOutbox.replyMarkup })
      .from(s.telegramOutbox)
      .where(eq(s.telegramOutbox.chatId, chatId))
      .orderBy(desc(s.telegramOutbox.id))
      .limit(1);
    const kb = row?.markup as { inline_keyboard: { text: string; callback_data?: string }[][] };
    return kb.inline_keyboard.flat().flatMap((b) => (b.callback_data ? [b.callback_data] : []));
  };

  const dispatch = () => {
    if (!app.notify) throw new Error('notify yo‘q');
    return app.notify.dispatcher.run();
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    const vapid = generateVapidKeys();
    app = await buildApp({
      env: loadEnv({
        NODE_ENV: 'test',
        APP_URL: 'https://diler.example.uz',
        UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-b16-')),
        CRON_KEY,
        VAPID_PUBLIC_KEY: vapid.publicKey,
        VAPID_PRIVATE_KEY: vapid.privateKey,
        SETTINGS_ENCRYPTION_KEY: 'test-settings-key-0123456789abcdef',
      }),
      database: createDatabase(url ?? ''),
      telegramCall: fakeTelegram,
      pushFetch: (u) => {
        pushCalls.push({ url: u, status: pushStatus });
        return Promise.resolve({ status: pushStatus });
      },
      autoDispatch: false,
      dispatchSleep: () => Promise.resolve(),
    });
    await app.ready();
    cfg = agentConfigSchema.parse((await as(AGENT1, 'GET', '/agent/config')).json());
    delivery = firstDeliveryDay(new Date(), cfg) ?? '';
    const shops = shopListSchema.parse((await as(AGENT1, 'GET', '/shops?sort=name')).json());
    shopId = shops.items.find((x) => x.name === 'MOCK Mehrob market')?.id ?? '';
    const cat = catalogListSchema.parse(
      (await as(AGENT1, 'GET', `/products?shopId=${shopId}`)).json(),
    );
    products = cat.items.filter((p) => p.packPrice !== null && p.availability !== 'OUT');
    await database.db.update(s.stock).set({ onHand: 500, reserved: 0 });
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  beforeEach(() => {
    failNext.clear();
  });

  it('bot ulanmagan: holat, me, link 409', async () => {
    const st = telegramStatusSchema.parse((await as(ADMIN, 'GET', '/admin/telegram')).json());
    expect(st.status).toBe('DISCONNECTED');
    expect(st.configured).toBe(true);
    const me = meTelegramSchema.parse((await as(AGENT1, 'GET', '/me/telegram')).json());
    expect(me).toMatchObject({ available: false, connected: false });
    expect((await as(AGENT1, 'POST', '/me/telegram/link')).statusCode).toBe(409);
  });

  it('token: faqat ADMIN; noto‘g‘ri token 400; ulanadi; bazada shifrlangan', async () => {
    expect((await as(AGENT1, 'PUT', '/admin/telegram/token', { token: TOKEN })).statusCode).toBe(
      403,
    );
    expect((await as(ADMIN, 'PUT', '/admin/telegram/token', { token: 'abc' })).statusCode).toBe(
      400,
    );
    const bad = await as(ADMIN, 'PUT', '/admin/telegram/token', {
      token: '987654321:AAH-wrong-token-for-tests-abcdefghijkl',
    });
    expect(bad.statusCode).toBe(400);

    const res = await as(ADMIN, 'PUT', '/admin/telegram/token', { token: TOKEN });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.body).not.toContain('AAH-bot-token');
    const st = telegramStatusSchema.parse(res.json());
    expect(st).toMatchObject({ status: 'CONNECTED', tokenLast4: 'mnop' });
    expect(st.bot?.username).toBe('barff_test_bot');
    const hook = calls.find((c) => c.method === 'setWebhook');
    expect(hook?.params.url).toBe('https://diler.example.uz/api/v1/telegram/webhook');
    expect(webhookSecret).toMatch(/^[0-9a-f]{64}$/);

    // Token bazada ochiq ko'rinmaydi (shifr), audit'da ham yo'q.
    const [row] = await database.db.select().from(s.telegramBot);
    expect(row?.tokenEnc).toBeTruthy();
    expect(row?.tokenEnc).not.toContain('AAH-bot-token');
    expect(row?.tokenEnc).not.toContain('123456789');
    expect(row?.webhookSecretHash).not.toBe(webhookSecret);
    const audits = await database.db
      .select()
      .from(s.auditLogs)
      .where(eq(s.auditLogs.action, 'TELEGRAM_TOKEN_SET'));
    expect(audits).toHaveLength(1);
    expect(JSON.stringify(audits[0])).not.toContain('AAH-bot-token');
  });

  it('webhook: maxfiy kalit noto‘g‘ri — 401; to‘g‘ri — 200', async () => {
    expect((await webhook({}, 'wrong-secret')).statusCode).toBe(401);
    expect((await webhook({}, '')).statusCode).toBe(401);
    expect((await webhook({})).statusCode).toBe(200);
  });

  it('foydalanuvchi ulash: deep link kodi bir martalik; boshqa chatga ishlamaydi', async () => {
    const code = await linkUser(AGENT1, CHAT_AGENT);
    const me = meTelegramSchema.parse((await as(AGENT1, 'GET', '/me/telegram')).json());
    expect(me).toMatchObject({
      available: true,
      connected: true,
      username: `u${String(CHAT_AGENT)}`,
    });
    // Ikkinchi marta — eskirgan.
    await privateMsg(9999, `/start ${code}`);
    const [stranger] = await database.db
      .select({ id: s.users.id })
      .from(s.users)
      .where(eq(s.users.telegramChatId, 9999));
    expect(stranger).toBeUndefined();
    await linkUser(ADMIN, CHAT_ADMIN);
    await linkUser(COURIER1, CHAT_COURIER);
  });

  it('guruh: /ulash KOD bilan ulanadi', async () => {
    const res = await as(ADMIN, 'POST', '/admin/telegram/group-code', { purpose: 'ADMINS' });
    expect(res.statusCode, res.body).toBe(200);
    const { code } = telegramGroupCodeSchema.parse(res.json());
    await webhook({
      message: {
        message_id: 2,
        chat: { id: CHAT_GROUP, type: 'supergroup', title: 'BARFF Adminlar' },
        from: { id: CHAT_ADMIN, first_name: 'A' },
        text: `/ulash@barff_test_bot ${code}`,
      },
    });
    const st = telegramStatusSchema.parse((await as(ADMIN, 'GET', '/admin/telegram')).json());
    expect(st.groups).toEqual([
      expect.objectContaining({ title: 'BARFF Adminlar', purpose: 'ADMINS', type: 'SUPERGROUP' }),
    ]);
    expect(st.linkedUsers).toBe(3);
  });

  it('yangi buyurtma → admin (shaxsiy + guruh) Telegram tugmalari; agentga emas', async () => {
    const o = await newOrder();
    const notes = await database.db
      .select({ type: s.notifications.type, userId: s.notifications.userId })
      .from(s.notifications)
      .innerJoin(s.orders, eq(s.orders.id, s.notifications.orderId))
      .where(eq(s.orders.publicId, o.id));
    expect(notes.map((n) => n.type)).toContain('ORDER_NEW');
    const adminButtons = await buttonsFor(CHAT_ADMIN);
    expect(adminButtons.some((b) => b.startsWith(`o:${o.id}:c:`))).toBe(true);
    expect(adminButtons.some((b) => b.startsWith(`o:${o.id}:r:`))).toBe(true);
    expect((await buttonsFor(CHAT_GROUP)).some((b) => b.startsWith(`o:${o.id}:c:`))).toBe(true);
    const agentRows = await database.db
      .select()
      .from(s.telegramOutbox)
      .where(eq(s.telegramOutbox.chatId, CHAT_AGENT));
    expect(agentRows).toHaveLength(0);

    const r = await dispatch();
    expect(r.telegram).toBeGreaterThanOrEqual(2);
    const sent = calls.filter((c) => c.method === 'sendMessage');
    expect(sent.some((c) => c.params.chat_id === CHAT_GROUP)).toBe(true);
    expect(sent.every((c) => c.params.parse_mode === 'HTML')).toBe(true);
  });

  it('inline tasdiqlash: begona/agent — ruxsat yo‘q; admin — tasdiqlaydi; ikkinchi bosish ishlamaydi', async () => {
    const o = await newOrder();
    await dispatch();
    const data = (await buttonsFor(CHAT_ADMIN)).find((b) => b.startsWith(`o:${o.id}:c:`)) ?? '';
    expect(data).not.toBe('');

    await press(424242, data);
    expect(lastAnswer()).toMatch(/Ruxsat yo/);
    expect((await statusOf(o.id)).st).toBe('NEW');

    await press(CHAT_AGENT, data);
    expect(lastAnswer()).toMatch(/Ruxsat yo/);
    expect((await statusOf(o.id)).st).toBe('NEW');

    // Soxta nonce — rad.
    await press(CHAT_ADMIN, data.replace(/:[^:]+$/, ':AAAAAAAAAAAAAAAA'));
    expect((await statusOf(o.id)).st).toBe('NEW');

    await press(CHAT_ADMIN, data);
    expect((await statusOf(o.id)).st).toBe('CONFIRMED');
    const edit = [...calls].reverse().find((c) => c.method === 'editMessageText');
    expect(String(edit?.params.text)).toMatch(/Tasdiqlandi — MOCK/);

    // Guruhdagi boshqa nusxa — "allaqachon"; holat va hodisalar o'zgarmaydi.
    const events = async () =>
      (
        await database.db
          .select({ id: s.orderEvents.id })
          .from(s.orderEvents)
          .innerJoin(s.orders, eq(s.orders.id, s.orderEvents.orderId))
          .where(eq(s.orders.publicId, o.id))
      ).length;
    const before = await events();
    await press(CHAT_ADMIN, data, CHAT_GROUP, 9);
    expect(lastAnswer()).toMatch(/Allaqachon/);
    expect(await events()).toBe(before);

    // Agentga "tasdiqlandi" (ilova + shaxsiy Telegram).
    const agentNote = await database.db
      .select({ type: s.notifications.type, tg: s.notifications.tgState })
      .from(s.notifications)
      .innerJoin(s.orders, eq(s.orders.id, s.notifications.orderId))
      .where(and(eq(s.orders.publicId, o.id), eq(s.notifications.type, 'ORDER_CONFIRMED')));
    expect(agentNote).toEqual([{ type: 'ORDER_CONFIRMED', tg: 'SENT' }]);
  });

  it('inline rad etish: sabab tanlanadi, REJECTED', async () => {
    const o = await newOrder();
    const data = (await buttonsFor(CHAT_ADMIN)).find((b) => b.startsWith(`o:${o.id}:r:`)) ?? '';
    await press(CHAT_ADMIN, data);
    expect((await statusOf(o.id)).st).toBe('NEW');
    const kb = [...calls].reverse().find((c) => c.method === 'editMessageReplyMarkup');
    expect(JSON.stringify(kb?.params)).toContain(`o:${o.id}:r0:`);
    await press(CHAT_ADMIN, data.replace(':r:', ':r0:'));
    expect((await statusOf(o.id)).st).toBe('REJECTED');
    const [row] = await database.db
      .select({ reason: s.orders.rejectReason })
      .from(s.orders)
      .where(eq(s.orders.publicId, o.id));
    expect(row?.reason).toBe('Qarz limiti oshgan');
  });

  it('kuryer botdan qabul qiladi (faqat o‘ziniki)', async () => {
    const o = await newOrder();
    const [courier] = await database.db
      .select({ id: s.users.publicId })
      .from(s.users)
      .where(eq(s.users.phone, COURIER1));
    await database.db
      .update(s.users)
      .set({ courierStatus: 'FREE' })
      .where(eq(s.users.phone, COURIER1));
    const move = async (p: string, body: Record<string, unknown>) => {
      const v = (await statusOf(o.id)).v;
      const r = await as(p, 'POST', `/orders/${o.id}/transition`, body, { 'if-match': String(v) });
      expect(r.statusCode, r.body).toBe(200);
      return orderDetailSchema.parse(r.json());
    };
    const pick = await move(WAREHOUSE, { to: 'PICKING' });
    await move(WAREHOUSE, {
      to: 'READY',
      items: pick.items.map((it) => ({ productId: it.productId, pickedQty: it.qtyPacks })),
    });
    const a = await as(WAREHOUSE, 'POST', `/orders/${o.id}/assign`, {
      courierId: courier?.id ?? '',
      version: (await statusOf(o.id)).v,
    });
    expect(a.statusCode, a.body).toBe(200);
    const data = (await buttonsFor(CHAT_COURIER)).find((b) => b.startsWith(`o:${o.id}:k:`)) ?? '';
    expect(data).not.toBe('');
    // Admin kuryer tugmasini bosa olmaydi.
    await press(CHAT_ADMIN, data);
    expect(lastAnswer()).toMatch(/Ruxsat yo/);
    await press(CHAT_COURIER, data);
    expect(['ACCEPTED', 'ON_THE_WAY']).toContain((await statusOf(o.id)).st);
    const nav = [...calls].reverse().find((c) => c.method === 'sendMessage');
    expect(JSON.stringify(nav?.params)).toContain('yandex');
  });

  it('outbox: 429 — retry_after; xato — 5 marta, keyin FAILED; 403 — chat uziladi', async () => {
    await database.db.delete(s.telegramOutbox);
    await database.db.insert(s.telegramOutbox).values([
      { chatId: CHAT_AGENT, text: 'a' },
      { chatId: CHAT_COURIER, text: 'b' },
    ]);
    failNext.set(CHAT_AGENT, new TelegramError(429, 'Too Many Requests', 30));
    failNext.set(CHAT_COURIER, new TelegramError(500, 'Internal'));
    await dispatch();
    const rows = await database.db.select().from(s.telegramOutbox);
    const a = rows.find((r) => r.chatId === CHAT_AGENT);
    const b = rows.find((r) => r.chatId === CHAT_COURIER);
    expect(a?.status).toBe('PENDING');
    expect(a?.attempts).toBe(0);
    expect((a?.nextTryAt.getTime() ?? 0) - Date.now()).toBeGreaterThan(20_000);
    expect(b).toMatchObject({ status: 'PENDING', attempts: 1 });

    // 5-urinishdan keyin — FAILED.
    for (let i = 0; i < 6; i++) {
      await database.db
        .update(s.telegramOutbox)
        .set({ nextTryAt: new Date(Date.now() - 1000) })
        .where(eq(s.telegramOutbox.chatId, CHAT_COURIER));
      failNext.set(CHAT_COURIER, new TelegramError(500, 'Internal'));
      await dispatch();
    }
    const [failed] = await database.db
      .select()
      .from(s.telegramOutbox)
      .where(eq(s.telegramOutbox.chatId, CHAT_COURIER));
    expect(failed).toMatchObject({ status: 'FAILED', attempts: 5 });

    // 403: foydalanuvchi botni bloklagan — ulanish uziladi.
    await database.db
      .update(s.telegramOutbox)
      .set({ nextTryAt: new Date(Date.now() - 1000) })
      .where(eq(s.telegramOutbox.chatId, CHAT_AGENT));
    failNext.set(CHAT_AGENT, new TelegramError(403, 'Forbidden: bot was blocked by the user'));
    await dispatch();
    const me = meTelegramSchema.parse((await as(AGENT1, 'GET', '/me/telegram')).json());
    expect(me.connected).toBe(false);
  });

  it('ilova ichida: ro‘yxat, o‘qilmagan soni, hammasini o‘qildi', async () => {
    const list = notificationListSchema.parse((await as(AGENT1, 'GET', '/notifications')).json());
    expect(list.items.length).toBeGreaterThan(0);
    expect(list.unread).toBeGreaterThan(0);
    expect(list.items[0]?.orderId).toMatch(/^[0-9A-Z]{26}$/);
    expect((await as(AGENT1, 'POST', '/notifications/read', { all: true })).statusCode).toBe(204);
    const after = notificationListSchema.parse((await as(AGENT1, 'GET', '/notifications')).json());
    expect(after.unread).toBe(0);
    // Boshqa foydalanuvchiniki ko'rinmaydi.
    const admin = notificationListSchema.parse((await as(ADMIN, 'GET', '/notifications')).json());
    expect(admin.unread).toBeGreaterThan(0);
  });

  it('web-push: obuna, yuborish, 410 — obuna o‘chadi', async () => {
    const cfgRes = await as(AGENT1, 'GET', '/push/config');
    expect(cfgRes.json<{ publicKey: string }>().publicKey).toMatch(/^[\w-]{87}$/);
    const ua = createECDH('prime256v1');
    ua.generateKeys();
    const sub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/test-endpoint',
      keys: {
        p256dh: ua.getPublicKey().toString('base64url'),
        auth: randomBytes(16).toString('base64url'),
      },
    };
    expect((await as(AGENT1, 'POST', '/push/subscribe', sub)).statusCode).toBe(204);
    await database.db
      .update(s.notifications)
      .set({ pushState: 'SKIPPED' })
      .where(eq(s.notifications.pushState, 'PENDING'));
    await newOrder(); // admin — ORDER_NEW (agentga push yo'q)
    const o = await newOrder();
    await as(
      ADMIN,
      'POST',
      `/orders/${o.id}/transition`,
      { to: 'CONFIRMED' },
      {
        'if-match': String((await statusOf(o.id)).v),
      },
    );
    pushStatus = 201;
    const r = await dispatch();
    expect(r.push).toBeGreaterThanOrEqual(1);
    expect(pushCalls.some((c) => c.url === sub.endpoint)).toBe(true);

    pushStatus = 410;
    const o2 = await newOrder();
    await as(
      ADMIN,
      'POST',
      `/orders/${o2.id}/transition`,
      { to: 'CONFIRMED' },
      {
        'if-match': String((await statusOf(o2.id)).v),
      },
    );
    await dispatch();
    const subs = await database.db.select().from(s.pushSubscriptions);
    expect(subs).toHaveLength(0);
  });

  it('cron: kalitsiz 401; kalit bilan — eslatmalar (30 daq NEW bir marta)', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/v1/cron/tick' })).statusCode).toBe(401);
    const o = await newOrder();
    await database.db
      .update(s.orders)
      .set({ createdAt: new Date(Date.now() - 45 * 60_000) })
      .where(eq(s.orders.publicId, o.id));
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/cron/tick',
      headers: { 'x-cron-key': CRON_KEY },
    });
    expect(res.statusCode, res.body).toBe(200);
    const again = await runNotifyReminders(database.db);
    expect(again.stale).toBe(0);
    const stale = await database.db
      .select()
      .from(s.notifications)
      .innerJoin(s.orders, eq(s.orders.id, s.notifications.orderId))
      .where(and(eq(s.orders.publicId, o.id), eq(s.notifications.type, 'ORDER_STALE')));
    expect(stale.length).toBeGreaterThan(0);
  });

  it('uzish: webhook o‘chadi, keyingi webhook — 401', async () => {
    const res = await as(ADMIN, 'DELETE', '/admin/telegram/token');
    expect(res.statusCode).toBe(200);
    expect(telegramStatusSchema.parse(res.json()).status).toBe('DISCONNECTED');
    expect(calls.some((c) => c.method === 'deleteWebhook')).toBe(true);
    expect((await webhook({})).statusCode).toBe(401);
  });
});
