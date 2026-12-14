import {
  TELEGRAM_KEY_RE,
  authTokenResponseSchema,
  telegramLinkedUserListSchema,
  telegramPersonalRouteSchema,
  telegramPurgeSchema,
  telegramRoleKeyListSchema,
  telegramRoleKeySchema,
} from '@barff/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_STAFF } from '../../db/seed-data';
import { TelegramError, type TelegramCall } from '../../lib/telegram-api';
import { BOT } from './texts';
import { personalTargetsFor } from './hub';

/** B27: rol kalitlari, telefon moslik, admin kaliti, shaxsiy xabarlar matritsasi (docs/16 §8). */

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const ADMIN = phone('admin');
const AGENT1 = phone('agent1');
const COURIER1 = phone('courier1');
const TOKEN = '123456789:AAH-bot-token-for-tests-abcdefghijklmnop';

interface Call {
  method: string;
  params: Record<string, unknown>;
}

describe.skipIf(!url)('Telegram rol kalitlari (B27, MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  const tokens = new Map<string, string>();
  const calls: Call[] = [];
  let webhookSecret = '';
  let msgId = 100;
  let updateId = 1;
  const keys = new Map<string, string>();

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
      msgId += 1;
      return Promise.resolve({ message_id: msgId } as T);
    }
    if (method === 'deleteMessage' && params.message_id === 9003)
      return Promise.reject(new TelegramError(400, 'Bad Request: message to delete not found'));
    if (method === 'deleteMessage' && params.message_id === 9004)
      return Promise.reject(new TelegramError(400, "Bad Request: message can't be deleted"));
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
  ) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${await token(p)}` },
      ...(payload === undefined ? {} : { payload }),
    });

  const webhook = (update: Record<string, unknown>) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/telegram/webhook',
      headers: { 'x-telegram-bot-api-secret-token': webhookSecret },
      payload: { update_id: updateId++, ...update },
    });

  const say = async (chatId: number, text: string) => {
    const res = await webhook({
      message: {
        message_id: 1,
        chat: { id: chatId, type: 'private' },
        from: { id: chatId, first_name: 'T', username: `u${String(chatId)}` },
        text,
      },
    });
    expect(res.statusCode).toBe(200);
  };

  const share = async (chatId: number, phoneNumber: string, userId = chatId) => {
    const res = await webhook({
      message: {
        message_id: 2,
        chat: { id: chatId, type: 'private' },
        from: { id: chatId, first_name: 'T', username: `u${String(chatId)}` },
        contact: { phone_number: phoneNumber, first_name: 'T', user_id: userId },
      },
    });
    expect(res.statusCode).toBe(200);
  };

  const sent = (chatId: number) =>
    calls.filter((c) => c.method === 'sendMessage' && c.params.chat_id === chatId);
  const lastText = (chatId: number) => {
    const text = sent(chatId).at(-1)?.params.text;
    return typeof text === 'string' ? text : '';
  };
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const chatOf = async (p: string) => {
    const [u] = await database.db
      .select({ chatId: s.users.telegramChatId, linkedPhone: s.users.telegramPhone })
      .from(s.users)
      .where(eq(s.users.phone, p));
    return u;
  };

  const rotate = async (role: string) => {
    const res = await as(ADMIN, 'POST', `/admin/telegram/keys/${role}`);
    expect(res.statusCode, res.body).toBe(200);
    const k = telegramRoleKeySchema.parse(res.json());
    keys.set(role, k.key ?? '');
    return k.key ?? '';
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({
        NODE_ENV: 'test',
        APP_URL: 'https://diler.example.uz',
        UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-b27-')),
        SETTINGS_ENCRYPTION_KEY: 'test-settings-key-0123456789abcdef',
      }),
      database: createDatabase(url ?? ''),
      telegramCall: fakeTelegram,
      autoDispatch: false,
      dispatchSleep: () => Promise.resolve(),
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  it('kalitlar: faqat ADMIN; yaratiladi; bazada shifrlangan va xeshlangan', async () => {
    expect((await as(AGENT1, 'GET', '/admin/telegram/keys')).statusCode).toBe(403);
    expect((await as(AGENT1, 'POST', '/admin/telegram/keys/COURIER')).statusCode).toBe(403);
    const empty = telegramRoleKeyListSchema.parse(
      (await as(ADMIN, 'GET', '/admin/telegram/keys')).json(),
    );
    expect(empty.map((k) => k.key)).toEqual([null, null, null, null]);
    expect((await as(ADMIN, 'POST', '/admin/telegram/keys/MANAGER')).statusCode).toBe(400);

    const key = await rotate('COURIER');
    expect(key).toMatch(TELEGRAM_KEY_RE);
    await rotate('AGENT');
    const list = await as(ADMIN, 'GET', '/admin/telegram/keys');
    expect(list.headers['cache-control']).toBe('no-store');
    const byRole = telegramRoleKeyListSchema.parse(list.json());
    expect(byRole.find((k) => k.role === 'COURIER')?.key).toBe(key);

    const [row] = await database.db
      .select()
      .from(s.telegramRoleKeys)
      .where(eq(s.telegramRoleKeys.role, 'COURIER'));
    expect(row?.keyEnc).not.toContain(key);
    expect(row?.keyHash).toMatch(/^[0-9a-f]{64}$/);
    const audits = await database.db
      .select()
      .from(s.auditLogs)
      .where(eq(s.auditLogs.action, 'TELEGRAM_KEY_ROTATED'));
    expect(JSON.stringify(audits)).not.toContain(key);

    // Bot ulanadi (kalitlar botdan oldin ham yaratiladi).
    expect((await as(ADMIN, 'PUT', '/admin/telegram/token', { token: TOKEN })).statusCode).toBe(
      200,
    );
  });

  it('kuryer: /start → kalit → o‘z raqami; begona raqam va boshqa rol raqami rad', async () => {
    const chat = 6001;
    await say(chat, '/start');
    expect(lastText(chat)).toBe(esc(BOT.askKey));
    // Kalitga o'xshamagan matn — urinish hisoblanmaydi.
    await say(chat, 'salom');
    expect(lastText(chat)).toBe(esc(BOT.askKey));

    // Kalit: kichik harf, chiziqchasiz ham qabul qilinadi.
    await say(chat, (keys.get('COURIER') ?? '').replace(/-/g, '').toLowerCase());
    expect(lastText(chat)).toBe(esc(BOT.askContact));
    const kb = sent(chat).at(-1)?.params.reply_markup as {
      keyboard: { request_contact?: boolean }[][];
    };
    expect(kb.keyboard[0]?.[0]?.request_contact).toBe(true);

    // Boshqa odamning kontakti — rad (raqam yozib yuborib bo'lmaydi).
    await share(chat, COURIER1.slice(1), 424242);
    expect(lastText(chat)).toBe(esc(BOT.contactNotOwn));
    // Agentning raqami kuryer kaliti bilan — rad, jarayon bekor.
    await share(chat, AGENT1);
    expect(lastText(chat)).toBe(esc(BOT.phoneMismatch));
    expect((await chatOf(AGENT1))?.chatId).toBeNull();
    await share(chat, COURIER1);
    expect(lastText(chat)).toBe(esc(BOT.keyFirst));

    // To'g'ri: kalit + o'z raqami (Telegram "+" siz yuboradi).
    await say(chat, keys.get('COURIER') ?? '');
    await share(chat, COURIER1.slice(1));
    expect(sent(chat).at(-2)?.params.text).toBe(esc(BOT.phoneOk));
    expect(lastText(chat)).toContain('MOCK');
    expect(await chatOf(COURIER1)).toEqual({ chatId: chat, linkedPhone: COURIER1 });
    const cmds = calls.filter(
      (c) =>
        c.method === 'setMyCommands' &&
        (c.params.scope as { chat_id?: number } | undefined)?.chat_id === chat,
    );
    expect(JSON.stringify(cmds.at(-1)?.params.commands)).toContain('kassa');
  });

  it('noto‘g‘ri kalit 5 marta — 1 soat blok', async () => {
    const chat = 6002;
    for (let i = 0; i < 4; i += 1) {
      await say(chat, 'AAAA-BBBB-CCCC');
      expect(lastText(chat)).toBe(esc(BOT.keyInvalid));
    }
    await say(chat, 'AAAA-BBBB-CCCC');
    expect(lastText(chat)).toBe(esc(BOT.keyBlocked));
    await say(chat, keys.get('AGENT') ?? '');
    expect(lastText(chat)).toBe(esc(BOT.keyBlocked));
  });

  it('kalit yangilanadi: eskisi ishlamaydi, mavjud bog‘lanish saqlanadi', async () => {
    const chat = 6003;
    const old = keys.get('AGENT') ?? '';
    await say(chat, old);
    expect(lastText(chat)).toBe(esc(BOT.askContact));
    const fresh = await rotate('AGENT');
    expect(fresh).not.toBe(old);
    // Eski kalit bilan boshlangan jarayon bekor.
    await share(chat, AGENT1);
    expect(lastText(chat)).toBe(esc(BOT.keyFirst));
    await say(chat, old);
    expect(lastText(chat)).toBe(esc(BOT.keyInvalid));
    await say(chat, fresh);
    await share(chat, AGENT1);
    expect((await chatOf(AGENT1))?.chatId).toBe(chat);

    await rotate('COURIER');
    expect((await chatOf(COURIER1))?.chatId).toBe(6001);
  });

  it('admin kaliti: admin ulanadi; /tozalash faqat adminga; bot xabarlari o‘chiriladi', async () => {
    const chat = 6004;
    await rotate('ADMIN');
    // Admin kaliti bilan agent raqami — rad.
    await say(chat, keys.get('ADMIN') ?? '');
    await share(chat, AGENT1);
    expect(lastText(chat)).toBe(esc(BOT.phoneMismatch));
    await say(chat, keys.get('ADMIN') ?? '');
    await share(chat, ADMIN);
    expect((await chatOf(ADMIN))?.chatId).toBe(chat);

    // Agent /tozalash — noma'lum buyruq.
    await say(6003, '/tozalash');
    expect(lastText(6003)).not.toContain('o‘chirasizmi');

    const now = Date.now();
    await database.db.insert(s.telegramOutbox).values([
      { chatId: 6001, text: 'a', status: 'SENT', sentAt: new Date(now), tgMessageId: 9001 },
      { chatId: 6003, text: 'b', status: 'SENT', sentAt: new Date(now), tgMessageId: 9002 },
      { chatId: 6003, text: 'c', status: 'SENT', sentAt: new Date(now), tgMessageId: 9003 },
      { chatId: 6003, text: 'd', status: 'SENT', sentAt: new Date(now), tgMessageId: 9004 },
      {
        chatId: 6001,
        text: 'eski',
        status: 'SENT',
        sentAt: new Date(now - 50 * 3600_000),
        tgMessageId: 9005,
      },
    ]);
    await say(chat, '/tozalash');
    expect(lastText(chat)).toContain('o‘chirasizmi');
    // Agent tugmani bosa olmaydi.
    await webhook({
      callback_query: { id: 'x1', from: { id: 6003, first_name: 'A' }, data: 'pg:yes' },
    });
    expect(calls.filter((c) => c.method === 'deleteMessage')).toHaveLength(0);
    await webhook({
      callback_query: { id: 'x2', from: { id: chat, first_name: 'A' }, data: 'pg:yes' },
    });
    const deleted = calls
      .filter((c) => c.method === 'deleteMessage')
      .map((c) => c.params.message_id);
    expect(deleted).toEqual([9001, 9002, 9003, 9004]);
    const answer = calls.filter((c) => c.method === 'answerCallbackQuery').at(-1);
    expect(answer?.params.text).toBe(BOT.purgeDone(3, 1));

    // API orqali: faqat qolgan (o'chirib bo'lmagan) xabar; agentga 403.
    expect((await as(AGENT1, 'POST', '/admin/telegram/purge')).statusCode).toBe(403);
    const res = await as(ADMIN, 'POST', '/admin/telegram/purge');
    expect(telegramPurgeSchema.parse(res.json())).toEqual({ deleted: 0, failed: 1 });
  });

  it('ulangan hodimlar: raqam o‘zgarsa — ogohlantirish; admin uzadi', async () => {
    const list = () =>
      as(ADMIN, 'GET', '/admin/telegram/users').then((r) =>
        telegramLinkedUserListSchema.parse(r.json()),
      );
    const courier = (await list()).find((u) => u.phone === COURIER1);
    expect(courier).toMatchObject({ linkedPhone: COURIER1, phoneChanged: false });
    await database.db
      .update(s.users)
      .set({ phone: '+998909998877' })
      .where(eq(s.users.phone, COURIER1));
    const changed = (await list()).find((u) => u.id === courier?.id);
    expect(changed?.phoneChanged).toBe(true);

    expect(
      (await as(AGENT1, 'DELETE', `/admin/telegram/users/${courier?.id ?? ''}`)).statusCode,
    ).toBe(403);
    const del = await as(ADMIN, 'DELETE', `/admin/telegram/users/${courier?.id ?? ''}`);
    expect(del.statusCode).toBe(204);
    expect((await list()).some((u) => u.id === courier?.id)).toBe(false);
    await database.db
      .update(s.users)
      .set({ phone: COURIER1 })
      .where(eq(s.users.phone, '+998909998877'));
  });

  it('shaxsiy xabarlar matritsasi (R27): standart, saqlash, hub qo‘llaydi', async () => {
    const routes = z.array(telegramPersonalRouteSchema);
    const get = async () =>
      routes.parse((await as(ADMIN, 'GET', '/admin/telegram/personal-routes')).json());
    const initial = await get();
    const find = (event: string, target: string) =>
      initial.find((r) => r.event === event && r.target === target);
    expect(find('COURIER_ASSIGNED', 'COURIER')?.enabled).toBe(true);
    expect(find('ORDER_NEW', 'ADMINS')?.enabled).toBe(true);
    expect(find('DELIVERED', 'ADMINS')?.enabled).toBe(false);
    // Hodisa shu turga bormaydi — sozlanmaydi.
    expect(find('ORDER_NEW', 'COURIER')).toBeUndefined();
    expect(await personalTargetsFor(database.db, 'COURIER_ASSIGNED')).toEqual(
      new Set(['AGENT', 'COURIER']),
    );

    expect(
      (
        await as(AGENT1, 'PUT', '/admin/telegram/personal-routes', {
          routes: [{ event: 'COURIER_ASSIGNED', target: 'COURIER', enabled: false }],
        })
      ).statusCode,
    ).toBe(403);
    const saved = await as(ADMIN, 'PUT', '/admin/telegram/personal-routes', {
      routes: [
        { event: 'COURIER_ASSIGNED', target: 'COURIER', enabled: false },
        { event: 'DELIVERED', target: 'ADMINS', enabled: true },
        { event: 'ORDER_NEW', target: 'COURIER', enabled: true },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const after = routes.parse(saved.json());
    expect(after.find((r) => r.event === 'COURIER_ASSIGNED' && r.target === 'COURIER')).toEqual({
      event: 'COURIER_ASSIGNED',
      target: 'COURIER',
      enabled: false,
    });
    expect(after.some((r) => r.event === 'ORDER_NEW' && r.target === 'COURIER')).toBe(false);
    expect(await personalTargetsFor(database.db, 'COURIER_ASSIGNED')).toEqual(new Set(['AGENT']));
    expect(await personalTargetsFor(database.db, 'DELIVERED')).toEqual(
      new Set(['AGENT', 'ADMINS']),
    );
  });
});
