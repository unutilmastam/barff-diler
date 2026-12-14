import {
  agentConfigSchema,
  authTokenResponseSchema,
  catalogListSchema,
  companyRequisitesSchema,
  firstDeliveryDay,
  orderDetailSchema,
  pickListSchema,
  shopListSchema,
  stockListSchema,
  stockMovementListSchema,
  stockRowSchema,
  warehouseCourierListSchema,
  warehouseOrderDetailSchema,
  warehouseQueueSchema,
  warehouseSentListSchema,
  shortageReportListSchema,
  shortageReportSchema,
  type AgentConfig,
  type CatalogProduct,
  type OrderCreate,
  type OrderDetail,
} from '@barff/shared';
import { eq, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { MOCK_PACK_SIZE, SEED_STAFF } from '../../db/seed-data';
import { ulid } from '../../lib/ulid';

const url = process.env.TEST_DATABASE_URL;
const staff = (key: string) => SEED_STAFF.find((u) => u.key === key);
const phone = (key: string) => staff(key)?.phone ?? '';
const AGENT1 = phone('agent1');
const ADMIN = phone('admin');
const MANAGER = phone('manager');
const WAREHOUSE = phone('warehouse');

const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([24, 0, 0, 0]),
  Buffer.from('WEBPVP8 '),
  Buffer.alloc(16),
]);

const P = MOCK_PACK_SIZE;

describe.skipIf(!url)('Ombor (B12, MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  const tokens = new Map<string, string>();
  let cfg: AgentConfig;
  let shopId = '';
  let products: CatalogProduct[] = [];
  let delivery = '';
  let courier1 = '';
  let courier2 = '';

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
    method: 'GET' | 'POST' | 'PATCH' | 'PUT',
    path: string,
    payload?: unknown,
    headers: Record<string, string> = {},
  ) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${await token(p)}`, ...headers },
      ...(payload === undefined
        ? {}
        : Buffer.isBuffer(payload)
          ? { payload }
          : { payload: payload as Record<string, unknown> }),
    });

  const pid = (i: number) => products[i]?.id ?? '';
  /** Minimal summadan (500 000) oshadigan miqdor. */
  const enough = (i: number) => Math.ceil(600_000 / (products[i]?.packPrice ?? 1));

  const create = async (items: OrderCreate['items']): Promise<OrderDetail> => {
    const res = await as(AGENT1, 'POST', '/orders', {
      clientId: ulid(),
      shopId,
      items,
      deliveryDate: delivery,
      deliverySlot: cfg.deliverySlots[0] ?? '09:00-12:00',
      paymentMethod: 'CASH',
    } satisfies OrderCreate);
    expect(res.statusCode, res.body).toBe(201);
    return orderDetailSchema.parse(res.json());
  };

  const move = async (p: string, id: string, body: Record<string, unknown>, version: number) =>
    as(p, 'POST', `/orders/${id}/transition`, body, { 'if-match': String(version) });

  const stockOf = async (publicId: string) => {
    const list = stockListSchema.parse((await as(WAREHOUSE, 'GET', '/stock')).json());
    const row = list.items.find((i) => i.productId === publicId);
    if (!row) throw new Error('stock topilmadi');
    return row;
  };

  const userPublic = async (ph: string) => {
    const [u] = await database.db
      .select({ id: s.users.publicId })
      .from(s.users)
      .where(eq(s.users.phone, ph));
    return u?.id ?? '';
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-b12-')) }),
      database: createDatabase(url ?? ''),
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
    expect(products.length).toBeGreaterThan(2);
    courier1 = await userPublic(phone('courier1'));
    courier2 = await userPublic(phone('courier2'));
    // Toza boshlanish: 100 blokdan (qoldiq donada).
    await database.db.update(s.stock).set({ onHand: 100 * P, reserved: 0 });
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  it('qoldiq: kirim, tuzatish (sabab majburiy), manfiy bo‘lmaydi, tarix; diler — 403', async () => {
    const p = pid(0);
    const before = await stockOf(p);
    const inRes = await as(WAREHOUSE, 'POST', '/stock/movements', {
      productId: p,
      type: 'IN',
      qty: 40,
      note: 'Ishlab chiqarishdan',
    });
    expect(inRes.statusCode, inRes.body).toBe(201);
    expect(stockRowSchema.parse(inRes.json()).onHand).toBe(before.onHand + 40);

    expect(
      (await as(WAREHOUSE, 'POST', '/stock/movements', { productId: p, type: 'ADJUST', qty: -2 }))
        .statusCode,
    ).toBe(400);
    const tooMuch = await as(WAREHOUSE, 'POST', '/stock/movements', {
      productId: p,
      type: 'ADJUST',
      qty: -100_000,
      note: 'xato',
    });
    expect(tooMuch.statusCode).toBe(409);
    const adj = await as(ADMIN, 'POST', '/stock/movements', {
      productId: p,
      type: 'ADJUST',
      qty: -5,
      note: 'Singan',
    });
    expect(adj.statusCode, adj.body).toBe(201);
    expect((await stockOf(p)).onHand).toBe(before.onHand + 35);

    expect(
      (await as(AGENT1, 'POST', '/stock/movements', { productId: p, type: 'IN', qty: 1 }))
        .statusCode,
    ).toBe(403);
    expect(
      (await as(MANAGER, 'POST', '/stock/movements', { productId: p, type: 'IN', qty: 1 }))
        .statusCode,
    ).toBe(403);

    const hist = stockMovementListSchema.parse(
      (await as(WAREHOUSE, 'GET', `/stock/movements?productId=${p}`)).json(),
    );
    expect(hist.items[0]).toMatchObject({ type: 'ADJUST', qty: -5, note: 'Singan' });
    expect(hist.items[1]).toMatchObject({ type: 'IN', qty: 40 });
  });

  it('to‘liq oqim: qabul qilib yig‘ish → kamomad → diler rozi → tayyor (rasm) → kuryer → almashtirish → qaytarish', async () => {
    const order = await create([
      { productId: pid(0), qtyPacks: 6 },
      { productId: pid(1), qtyPacks: 4 },
    ]);
    const s0 = await stockOf(pid(0));

    // Navbatda NEW ko'rinadi (admin kutilmaydi).
    const queue = warehouseQueueSchema.parse(
      (await as(WAREHOUSE, 'GET', '/warehouse/queue')).json(),
    );
    const card = queue.items.find((i) => i.id === order.id);
    expect(card?.status).toBe('NEW');
    expect(card?.allowedTransitions).toContain('PICKING');
    expect(card?.lines).toBe(2);

    // Kunlik jami
    const pl = pickListSchema.parse(
      (await as(WAREHOUSE, 'GET', `/warehouse/pick-list?date=${delivery}`)).json(),
    );
    expect(pl.lines.find((l) => l.productId === pid(0))?.packs).toBeGreaterThanOrEqual(6);

    // NEW → PICKING: avtomatik CONFIRMED, qoldiq band
    const pick = await move(WAREHOUSE, order.id, { to: 'PICKING' }, order.version);
    expect(pick.statusCode, pick.body).toBe(200);
    const picking = orderDetailSchema.parse(pick.json());
    expect(picking.events.map((e) => e.to)).toEqual(['NEW', 'CONFIRMED', 'PICKING']);
    expect((await stockOf(pid(0))).reserved).toBe(s0.reserved + 6 * P);

    // READY — hamma qator belgilanmagan → 409
    const notAll = await move(
      WAREHOUSE,
      order.id,
      {
        to: 'READY',
        items: [
          { productId: pid(0), pickedQty: 6 },
          { productId: pid(1), pickedQty: 3 },
        ],
      },
      picking.version,
    );
    expect(notAll.statusCode).toBe(409);

    // Kamomad: 2-mahsulotdan 3 ta topildi
    const issue = await move(
      WAREHOUSE,
      order.id,
      {
        to: 'PICK_ISSUE',
        note: 'Yetmadi',
        items: [
          { productId: pid(0), pickedQty: 6 },
          { productId: pid(1), pickedQty: 3, note: '1 ta singan' },
        ],
      },
      picking.version,
    );
    expect(issue.statusCode, issue.body).toBe(200);
    const issued = orderDetailSchema.parse(issue.json());
    expect(issued.status).toBe('PICK_ISSUE');
    expect(issued.items.find((i) => i.productId === pid(1))).toMatchObject({
      pickedQty: 3,
      pickNote: '1 ta singan',
    });
    expect(issued.events.at(-1)?.meta).toMatchObject({
      issues: [{ productId: pid(1), need: 4 * P, picked: 3 * P, packSize: P }],
    });

    // Diler rozi: qator 3 ga tushadi, summa kamayadi, ortiqcha band bo'shaydi
    const s1Before = await stockOf(pid(1));
    const cont = await move(AGENT1, order.id, { to: 'PICKING' }, issued.version);
    expect(cont.statusCode, cont.body).toBe(200);
    const continued = orderDetailSchema.parse(cont.json());
    const line1 = continued.items.find((i) => i.productId === pid(1));
    expect(line1?.qtyPacks).toBe(3);
    expect(continued.total).toBe(issued.total - (line1?.unitPrice ?? 0));
    expect((await stockOf(pid(1))).reserved).toBe(s1Before.reserved - P);

    // Tayyor yuk rasmi
    const bad = await as(WAREHOUSE, 'POST', '/warehouse/packed-photos', Buffer.from('nope'), {
      'content-type': 'image/webp',
    });
    expect(bad.statusCode).toBe(400);
    const up = await as(WAREHOUSE, 'POST', '/warehouse/packed-photos', WEBP, {
      'content-type': 'image/webp',
    });
    expect(up.statusCode, up.body).toBe(201);
    const photoKey = up.json<{ key: string }>().key;

    const ready = await move(WAREHOUSE, order.id, { to: 'READY', photoKey }, continued.version);
    expect(ready.statusCode, ready.body).toBe(200);
    const readyOrder = orderDetailSchema.parse(ready.json());
    expect(readyOrder.items.every((i) => i.pickedQty === i.qtyPacks)).toBe(true);
    const wd = warehouseOrderDetailSchema.parse(
      (await as(WAREHOUSE, 'GET', `/warehouse/orders/${order.id}`)).json(),
    );
    expect(wd.packedPhotoUrl).toContain('/files/packed/');
    expect(wd.pickedLines).toBe(2);
    const img = await app.inject({ method: 'GET', url: wd.packedPhotoUrl ?? '' });
    expect(img.statusCode).toBe(200);

    // Kuryersiz ASSIGNED → 400; kuryer bilan → biriktiriladi
    expect(
      (await move(WAREHOUSE, order.id, { to: 'ASSIGNED' }, readyOrder.version)).statusCode,
    ).toBe(400);
    const asg = await move(
      WAREHOUSE,
      order.id,
      { to: 'ASSIGNED', courierId: courier1 },
      readyOrder.version,
    );
    expect(asg.statusCode, asg.body).toBe(200);
    const assigned = orderDetailSchema.parse(asg.json());
    expect(assigned.courier?.name).toBe(staff('courier1')?.fullName);
    const cr = await as(WAREHOUSE, 'GET', '/warehouse/couriers');
    expect(cr.statusCode, cr.body).toBe(200);
    const couriers = warehouseCourierListSchema.parse(cr.json());
    expect(couriers.items.find((c) => c.id === courier1)?.activeOrders).toBe(1);

    // Kuryerni almashtirish
    const same = await move(
      WAREHOUSE,
      order.id,
      { to: 'ASSIGNED', courierId: courier1 },
      assigned.version,
    );
    expect(same.statusCode).toBe(400);
    const swap = await move(
      WAREHOUSE,
      order.id,
      { to: 'ASSIGNED', courierId: courier2 },
      assigned.version,
    );
    expect(swap.statusCode, swap.body).toBe(200);
    const swapped = orderDetailSchema.parse(swap.json());
    expect(swapped.courier?.name).toBe(staff('courier2')?.fullName);
    expect(swapped.events.at(-1)?.meta).toMatchObject({ reassigned: true });

    // Qaytarish (ASSIGNED → READY): kuryer olib tashlanadi
    const back = await move(WAREHOUSE, order.id, { to: 'READY' }, swapped.version);
    expect(back.statusCode, back.body).toBe(200);
    expect(orderDetailSchema.parse(back.json()).courier).toBeNull();

    // Faoliyat jurnali
    const acts = await database.db
      .select({ action: s.activityLog.action })
      .from(s.activityLog)
      .where(eq(s.activityLog.entityId, order.id));
    expect(acts.map((a) => a.action)).toEqual(
      expect.arrayContaining(['PICK_STARTED', 'PICK_DONE', 'COURIER_ASSIGNED']),
    );
  });

  it('qoldiq yetmasa: omborchi 409, "baribir yig‘ish" (allowShortage) bilan boshlaydi', async () => {
    await database.db.update(s.stock).set({ onHand: 1, reserved: 0 });
    const order = await create([{ productId: pid(2), qtyPacks: 5 }]);
    const short = await move(WAREHOUSE, order.id, { to: 'PICKING' }, order.version);
    expect(short.statusCode).toBe(409);
    expect(short.json<{ error: { code: string } }>().error.code).toBe('STOCK_NOT_ENOUGH');
    // Omborchi CONFIRMED ga allowShortage bilan o'tkaza olmaydi — faqat yig'ishni boshlash.
    const ok = await move(
      WAREHOUSE,
      order.id,
      { to: 'PICKING', allowShortage: true },
      order.version,
    );
    expect(ok.statusCode, ok.body).toBe(200);
    await database.db.update(s.stock).set({ onHand: 100 * P });
  });

  it('require_admin_confirmation: NEW navbatda ko‘rinmaydi, omborchi qabul qila olmaydi (409)', async () => {
    const order = await create([{ productId: pid(0), qtyPacks: enough(0) }]);
    await database.db
      .insert(s.settings)
      .values({ key: 'require_admin_confirmation', value: true })
      .onDuplicateKeyUpdate({ set: { value: true } });
    try {
      const q = warehouseQueueSchema.parse((await as(WAREHOUSE, 'GET', '/warehouse/queue')).json());
      expect(q.requireAdminConfirmation).toBe(true);
      expect(q.items.some((i) => i.id === order.id)).toBe(false);
      const res = await move(WAREHOUSE, order.id, { to: 'PICKING' }, order.version);
      expect(res.statusCode).toBe(409);
      expect(res.json<{ error: { code: string } }>().error.code).toBe('FORBIDDEN_TRANSITION');
    } finally {
      await database.db
        .update(s.settings)
        .set({ value: false })
        .where(eq(s.settings.key, 'require_admin_confirmation'));
    }
  });

  it('admin panel: admin tasdig‘ini yoqadi — faqat ADMIN, auditga yoziladi (B20)', async () => {
    const order = await create([{ productId: pid(0), qtyPacks: enough(0) }]);
    expect(
      (await as(MANAGER, 'PUT', '/admin/settings/orders', { requireAdminConfirmation: true }))
        .statusCode,
    ).toBe(403);
    expect((await as(MANAGER, 'GET', '/admin/settings/orders')).json()).toEqual({
      requireAdminConfirmation: false,
    });
    const on = await as(ADMIN, 'PUT', '/admin/settings/orders', {
      requireAdminConfirmation: true,
    });
    expect(on.statusCode, on.body).toBe(200);
    expect(on.json()).toEqual({ requireAdminConfirmation: true });
    try {
      const q = warehouseQueueSchema.parse((await as(WAREHOUSE, 'GET', '/warehouse/queue')).json());
      expect(q.requireAdminConfirmation).toBe(true);
      expect(q.items.some((i) => i.id === order.id)).toBe(false);
      const logs = await database.db
        .select()
        .from(s.auditLogs)
        .where(eq(s.auditLogs.action, 'settings.order_flow'));
      expect(logs.at(-1)?.after).toEqual({ requireAdminConfirmation: true });
    } finally {
      const off = await as(ADMIN, 'PUT', '/admin/settings/orders', {
        requireAdminConfirmation: false,
      });
      expect(off.json()).toEqual({ requireAdminConfirmation: false });
    }
  });

  it('nakladnoy PDF va rekvizitlar', async () => {
    const order = await create([{ productId: pid(0), qtyPacks: enough(0) }]);
    const pdf = await as(WAREHOUSE, 'GET', `/orders/${order.id}/invoice.pdf`);
    expect(pdf.statusCode, pdf.body).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
    // B44: agent — o'z buyurtmasi; boshqa agent va biriktirilmagan kuryer — 404.
    expect((await as(AGENT1, 'GET', `/orders/${order.id}/invoice.pdf`)).statusCode).toBe(200);
    expect((await as(phone('agent2'), 'GET', `/orders/${order.id}/invoice.pdf`)).statusCode).toBe(
      404,
    );
    expect((await as(phone('courier1'), 'GET', `/orders/${order.id}/invoice.pdf`)).statusCode).toBe(
      404,
    );

    const req = companyRequisitesSchema.parse(
      (await as(MANAGER, 'GET', '/admin/settings/requisites')).json(),
    );
    expect(req.name).toContain('MOCK');
    const next = { ...req, name: 'MOCK BARFF Test MChJ', inn: '123456789' };
    expect((await as(MANAGER, 'PUT', '/admin/settings/requisites', next)).statusCode).toBe(403);
    const saved = await as(ADMIN, 'PUT', '/admin/settings/requisites', next);
    expect(saved.statusCode, saved.body).toBe(200);
    expect(
      companyRequisitesSchema.parse((await as(ADMIN, 'GET', '/admin/settings/requisites')).json())
        .inn,
    ).toBe('123456789');
  });

  it('B51: yuborilganlar — kuryer, dalil, kuzatuv; buyurtma tafsiloti omborchiga ochiq', async () => {
    const a = await create([{ productId: pid(0), qtyPacks: enough(0) }]);
    const b = await create([{ productId: pid(1), qtyPacks: enough(1) }]);
    const [c1] = await database.db
      .select({ id: s.users.id })
      .from(s.users)
      .where(eq(s.users.phone, phone('courier1')));
    const courierDbId = c1?.id ?? 0;
    await database.db
      .update(s.users)
      .set({ vehicle: '01 A 123 EA' })
      .where(eq(s.users.id, courierDbId));
    const now = new Date();
    const [ra, rb] = await Promise.all(
      [a.id, b.id].map(async (id) => {
        const [r] = await database.db
          .select({ id: s.orders.id })
          .from(s.orders)
          .where(eq(s.orders.publicId, id));
        return r?.id ?? 0;
      }),
    );
    // Test uchun to'g'ridan holat: a — yetkazilgan (rasm + imzo), b — yo'lda.
    await database.db
      .update(s.orders)
      .set({ status: 'DELIVERED', courierId: courierDbId, assignedAt: now, deliveredAt: now })
      .where(eq(s.orders.id, ra ?? 0));
    await database.db
      .update(s.orders)
      .set({ status: 'ON_THE_WAY', courierId: courierDbId, assignedAt: now, departedAt: now })
      .where(eq(s.orders.id, rb ?? 0));
    await database.db.insert(s.orderEvents).values({
      orderId: ra ?? 0,
      fromStatus: 'ON_THE_WAY',
      toStatus: 'DELIVERED',
      actorId: courierDbId,
      actorRole: 'COURIER',
      meta: { proofPhoto: 'proofs/01TESTPROOF0000000000000000.webp', signature: null },
    });

    const delivered = warehouseSentListSchema.parse(
      (await as(WAREHOUSE, 'GET', '/warehouse/sent?tab=delivered')).json(),
    );
    const da = delivered.items.find((i) => i.id === a.id);
    expect(da).toMatchObject({ status: 'DELIVERED', hasProof: true });
    expect(da?.courier).toMatchObject({
      name: staff('courier1')?.fullName,
      vehicle: '01 A 123 EA',
    });

    const active = warehouseSentListSchema.parse(
      (await as(WAREHOUSE, 'GET', '/warehouse/sent')).json(),
    );
    expect(active.items.find((i) => i.id === b.id)).toMatchObject({
      status: 'ON_THE_WAY',
      hasProof: false,
    });
    expect(active.items.some((i) => i.id === a.id)).toBe(false);

    // Tafsilot: omborchi ochadi (yetkazish dalili, kuryer mashinasi).
    const det = await as(WAREHOUSE, 'GET', `/orders/${a.id}`);
    expect(det.statusCode, det.body).toBe(200);
    const detail = orderDetailSchema.parse(det.json());
    expect(detail.deliveryProof?.photoUrl).toContain('/files/proofs/');
    expect(detail.courier?.vehicle).toBe('01 A 123 EA');
    expect(detail.allowedTransitions).toEqual([]);
    expect((await as(WAREHOUSE, 'GET', `/orders/${a.id}/receipts`)).statusCode).toBe(200);
    expect((await as(WAREHOUSE, 'GET', `/orders/${a.id}/invoice.pdf`)).statusCode).toBe(200);

    // Kuzatuv: yo'ldagisi — 200, yetkazilgani — 404.
    expect((await as(WAREHOUSE, 'GET', `/orders/${b.id}/tracking`)).statusCode).toBe(200);
    expect((await as(WAREHOUSE, 'GET', `/orders/${a.id}/tracking`)).statusCode).toBe(404);

    // Diler — yuborilganlar ro'yxati yopiq.
    expect((await as(AGENT1, 'GET', '/warehouse/sent')).statusCode).toBe(403);

    await database.db.delete(s.orderEvents).where(inArray(s.orderEvents.orderId, [ra ?? 0]));
  });

  it('B52: kamomad xabari — omborchi yuboradi, admin bildirishnoma oladi va "ko‘rildi" qiladi', async () => {
    expect((await as(WAREHOUSE, 'POST', '/warehouse/shortage-reports', {})).statusCode).toBe(400);
    expect(
      (
        await as(WAREHOUSE, 'POST', '/warehouse/shortage-reports', {
          items: [
            { productId: pid(0), qtyPacks: 2 },
            { productId: pid(0), qtyPacks: 3 },
          ],
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (await as(AGENT1, 'POST', '/warehouse/shortage-reports', { note: 'MOCK' })).statusCode,
    ).toBe(403);

    const res = await as(WAREHOUSE, 'POST', '/warehouse/shortage-reports', {
      items: [{ productId: pid(0), qtyPacks: 5 }],
      note: 'MOCK 2 ta yashik shikastlangan',
    });
    expect(res.statusCode, res.body).toBe(201);
    const rep = shortageReportSchema.parse(res.json());
    expect(rep).toMatchObject({ status: 'NEW', note: 'MOCK 2 ta yashik shikastlangan' });
    expect(rep.items[0]).toMatchObject({ productId: pid(0), qtyPacks: 5 });
    expect(rep.items[0]?.name.length).toBeGreaterThan(0);

    const notes = await database.db
      .select({ userId: s.notifications.userId, body: s.notifications.body })
      .from(s.notifications)
      .where(eq(s.notifications.type, 'SHORTAGE_REPORT'));
    expect(notes.length).toBeGreaterThanOrEqual(1);
    expect(notes[0]?.body).toContain('5 blok');

    const list = shortageReportListSchema.parse(
      (await as(ADMIN, 'GET', '/warehouse/shortage-reports')).json(),
    );
    expect(list.items[0]?.id).toBe(rep.id);
    expect(list.unseen).toBeGreaterThanOrEqual(1);

    expect(
      (await as(WAREHOUSE, 'POST', `/warehouse/shortage-reports/${rep.id}/seen`)).statusCode,
    ).toBe(403);
    const seen = await as(ADMIN, 'POST', `/warehouse/shortage-reports/${rep.id}/seen`);
    expect(seen.statusCode, seen.body).toBe(200);
    expect(shortageReportSchema.parse(seen.json())).toMatchObject({ status: 'SEEN' });
    expect(shortageReportSchema.parse(seen.json()).seenByName).toBeTruthy();
  });
});
