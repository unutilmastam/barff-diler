import {
  adminOrderDetailSchema,
  adminOrderListSchema,
  agentConfigSchema,
  apiErrorSchema,
  authTokenResponseSchema,
  catalogListSchema,
  firstDeliveryDay,
  orderDetailSchema,
  shopListSchema,
  type AgentConfig,
  type CatalogProduct,
  type OrderCreate,
  type OrderDetail,
} from '@barff/shared';
import { and, eq } from 'drizzle-orm';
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
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const AGENT1 = phone('agent1');
const ADMIN = phone('admin');
const MANAGER = phone('manager');
const WAREHOUSE = phone('warehouse');

describe.skipIf(!url)('Admin nazorati va tasdiqlash (B11, MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  const tokens = new Map<string, string>();
  let cfg: AgentConfig;
  let shopId = '';
  let products: CatalogProduct[] = [];
  let delivery = '';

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
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    payload?: unknown,
    headers: Record<string, string> = {},
  ) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${await token(p)}`, ...headers },
      ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
    });

  const price = (i: number) => products[i]?.packPrice ?? 0;
  const pid = (i: number) => products[i]?.id ?? '';

  const create = async (items?: OrderCreate['items']): Promise<OrderDetail> => {
    const res = await as(AGENT1, 'POST', '/orders', {
      clientId: ulid(),
      shopId,
      items: items ?? [{ productId: pid(0), qtyPacks: Math.ceil(600_000 / price(0)) }],
      deliveryDate: delivery,
      deliverySlot: cfg.deliverySlots[0] ?? '09:00-12:00',
      paymentMethod: 'CASH',
    } satisfies OrderCreate);
    expect(res.statusCode, res.body).toBe(201);
    return orderDetailSchema.parse(res.json());
  };

  const productRow = async (publicId: string) => {
    const [p] = await database.db
      .select({ id: s.products.id })
      .from(s.products)
      .where(eq(s.products.publicId, publicId));
    return p?.id ?? 0;
  };

  // Qoldiq bazada donada; test qiymatlari blokda (MOCK_PACK_SIZE dona).
  const P = MOCK_PACK_SIZE;
  const stockOf = async (publicId: string) => {
    const [row] = await database.db
      .select({ onHand: s.stock.onHand, reserved: s.stock.reserved })
      .from(s.stock)
      .where(eq(s.stock.productId, await productRow(publicId)));
    return row
      ? { onHand: row.onHand / P, reserved: row.reserved / P }
      : { onHand: 0, reserved: 0 };
  };

  const setStock = async (publicId: string, onHand: number, reserved = 0) => {
    await database.db
      .update(s.stock)
      .set({ onHand: onHand * P, reserved: reserved * P })
      .where(eq(s.stock.productId, await productRow(publicId)));
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-b11-')) }),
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
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  it('tasdiqlash: qoldiq band qilinadi, bekor qilinsa bo‘shatiladi; harakatlar yoziladi', async () => {
    await setStock(pid(0), 500);
    const o = await create();
    const qty = o.items[0]?.qtyPacks ?? 0;
    const res = await as(
      ADMIN,
      'POST',
      `/orders/${o.id}/transition`,
      { to: 'CONFIRMED' },
      { 'if-match': `"${String(o.version)}"` },
    );
    expect(res.statusCode, res.body).toBe(200);
    const confirmed = orderDetailSchema.parse(res.json());
    expect(confirmed.status).toBe('CONFIRMED');
    expect(confirmed.version).toBe(o.version + 1);
    expect(await stockOf(pid(0))).toEqual({ onHand: 500, reserved: qty });

    const cancel = await as(ADMIN, 'POST', `/orders/${o.id}/transition`, {
      to: 'CANCELLED',
      note: 'MOCK magazin yopiq',
      version: confirmed.version,
    });
    expect(cancel.statusCode, cancel.body).toBe(200);
    expect(await stockOf(pid(0))).toEqual({ onHand: 500, reserved: 0 });

    const moves = await database.db
      .select({ type: s.stockMovements.type, qty: s.stockMovements.qty })
      .from(s.stockMovements)
      .innerJoin(s.orders, eq(s.orders.id, s.stockMovements.orderId))
      .where(eq(s.orders.publicId, o.id));
    expect(moves.map((m) => m.type).sort()).toEqual(['RESERVE', 'UNRESERVE']);
  });

  it('bir vaqtda ikki tasdiqlash — biri 200, ikkinchisi 409; qoldiq bir marta band', async () => {
    await setStock(pid(1), 500);
    const o = await create([{ productId: pid(1), qtyPacks: Math.ceil(600_000 / price(1)) }]);
    const qty = o.items[0]?.qtyPacks ?? 0;
    const [a, b] = await Promise.all([
      as(ADMIN, 'POST', `/orders/${o.id}/transition`, { to: 'CONFIRMED', version: o.version }),
      as(MANAGER, 'POST', `/orders/${o.id}/transition`, { to: 'CONFIRMED', version: o.version }),
    ]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
    const loser = a.statusCode === 409 ? a : b;
    expect(['VERSION_CONFLICT', 'INVALID_TRANSITION']).toContain(
      apiErrorSchema.parse(loser.json()).error.code,
    );
    expect((await stockOf(pid(1))).reserved).toBe(qty);
    const events = await database.db
      .select({ to: s.orderEvents.toStatus })
      .from(s.orderEvents)
      .innerJoin(s.orders, eq(s.orders.id, s.orderEvents.orderId))
      .where(and(eq(s.orders.publicId, o.id), eq(s.orderEvents.toStatus, 'CONFIRMED')));
    expect(events).toHaveLength(1);
  });

  it('eskirgan versiya (If-Match) — 409 VERSION_CONFLICT', async () => {
    const o = await create();
    const edited = await as(ADMIN, 'PATCH', `/orders/${o.id}`, {
      items: [{ productId: pid(0), qtyPacks: (o.items[0]?.qtyPacks ?? 1) + 1 }],
      deliveryDate: o.deliveryDate,
      deliverySlot: o.deliverySlot,
      paymentMethod: 'CASH',
      version: o.version,
    });
    expect(edited.statusCode, edited.body).toBe(200);
    const stale = await as(
      ADMIN,
      'POST',
      `/orders/${o.id}/transition`,
      { to: 'CONFIRMED' },
      { 'if-match': String(o.version) },
    );
    expect(stale.statusCode).toBe(409);
    expect(apiErrorSchema.parse(stale.json()).error.code).toBe('VERSION_CONFLICT');
  });

  it('qoldiq yetmaydi: ombor — 409 STOCK_NOT_ENOUGH; admin allowShortage bilan o‘tkazadi', async () => {
    const o = await create([{ productId: pid(2), qtyPacks: Math.ceil(600_000 / price(2)) }]);
    const qty = o.items[0]?.qtyPacks ?? 0;
    await setStock(pid(2), qty - 1);
    const wh = await as(WAREHOUSE, 'POST', `/orders/${o.id}/transition`, { to: 'PICKING' });
    expect(wh.statusCode).toBe(409);
    const err = apiErrorSchema.parse(wh.json()).error;
    expect(err.code).toBe('STOCK_NOT_ENOUGH');
    expect(err.details).toMatchObject({
      lines: [{ productId: pid(2), need: qty * P, available: (qty - 1) * P, packSize: P }],
    });
    expect((await stockOf(pid(2))).reserved).toBe(0);

    const plain = await as(ADMIN, 'POST', `/orders/${o.id}/transition`, { to: 'CONFIRMED' });
    expect(plain.statusCode).toBe(409);
    const forced = await as(ADMIN, 'POST', `/orders/${o.id}/transition`, {
      to: 'CONFIRMED',
      allowShortage: true,
    });
    expect(forced.statusCode, forced.body).toBe(200);
    const d = orderDetailSchema.parse(forced.json());
    expect(d.events.at(-1)?.meta).toMatchObject({ shortage: [{ need: qty * P }] });
    expect((await stockOf(pid(2))).reserved).toBe(qty);

    // Ombor endi qabul qiladi (allaqachon band) — NEW→PICKING emas, CONFIRMED→PICKING.
    const pick = await as(WAREHOUSE, 'POST', `/orders/${o.id}/transition`, { to: 'PICKING' });
    expect(pick.statusCode, pick.body).toBe(200);
    expect((await stockOf(pid(2))).reserved).toBe(qty);
  });

  it('ombor NEW → PICKING: avtomatik CONFIRMED hodisasi va qoldiq band', async () => {
    await setStock(pid(0), 500);
    const o = await create();
    const res = await as(WAREHOUSE, 'POST', `/orders/${o.id}/transition`, { to: 'PICKING' });
    expect(res.statusCode, res.body).toBe(200);
    const d = orderDetailSchema.parse(res.json());
    expect(d.events.slice(-2).map((e) => [e.to, e.meta?.auto ?? false])).toEqual([
      ['CONFIRMED', true],
      ['PICKING', false],
    ]);
    expect((await stockOf(pid(0))).reserved).toBe(o.items[0]?.qtyPacks);
  });

  it('admin tahriri: faol (CONFIRMED) buyurtma — qoldiq qayta band, narx muzlatilgan; diler — 409', async () => {
    await setStock(pid(0), 500);
    const o = await create();
    const qty = o.items[0]?.qtyPacks ?? 0;
    const conf = orderDetailSchema.parse(
      (await as(ADMIN, 'POST', `/orders/${o.id}/transition`, { to: 'CONFIRMED' })).json(),
    );
    // Narx o'zgardi — tahrirda eski qator narxi saqlanishi kerak.
    await database.db
      .update(s.priceListItems)
      .set({ packPrice: (o.items[0]?.unitPrice ?? 0) + 5_000 })
      .where(eq(s.priceListItems.productId, await productRow(pid(0))));

    const byAgent = await as(AGENT1, 'PATCH', `/orders/${o.id}`, {
      items: [{ productId: pid(0), qtyPacks: qty }],
      deliveryDate: o.deliveryDate,
      deliverySlot: o.deliverySlot,
      paymentMethod: 'CASH',
      version: conf.version,
    });
    expect(byAgent.statusCode).toBe(409);

    const res = await as(ADMIN, 'PATCH', `/orders/${o.id}`, {
      items: [
        { productId: pid(0), qtyPacks: qty + 2 },
        { productId: pid(1), qtyPacks: 1 },
      ],
      deliveryDate: o.deliveryDate,
      deliverySlot: o.deliverySlot,
      paymentMethod: 'CASH',
      version: conf.version,
    });
    expect(res.statusCode, res.body).toBe(200);
    const d = orderDetailSchema.parse(res.json());
    expect(d.status).toBe('CONFIRMED');
    expect(d.items.find((i) => i.productId === pid(0))?.unitPrice).toBe(o.items[0]?.unitPrice);
    expect((await stockOf(pid(0))).reserved).toBe(qty + 2);
    expect(d.events.at(-1)).toMatchObject({ from: 'CONFIRMED', to: 'CONFIRMED' });
  });

  it('majburiy holat tuzatish: faqat ADMIN, sabab, audit; qoldiq izchil', async () => {
    await setStock(pid(0), 500);
    const o = await create();
    const conf = orderDetailSchema.parse(
      (await as(ADMIN, 'POST', `/orders/${o.id}/transition`, { to: 'CONFIRMED' })).json(),
    );
    const mgr = await as(MANAGER, 'POST', `/orders/${o.id}/force-status`, {
      to: 'NEW',
      reason: 'MOCK xato tasdiq',
      version: conf.version,
    });
    expect(mgr.statusCode).toBe(403);
    const noReason = await as(ADMIN, 'POST', `/orders/${o.id}/force-status`, {
      to: 'NEW',
      reason: '',
      version: conf.version,
    });
    expect(noReason.statusCode).toBe(400);
    const res = await as(ADMIN, 'POST', `/orders/${o.id}/force-status`, {
      to: 'NEW',
      reason: 'MOCK xato tasdiq',
      version: conf.version,
    });
    expect(res.statusCode, res.body).toBe(200);
    const d = orderDetailSchema.parse(res.json());
    expect(d.status).toBe('NEW');
    expect(d.events.at(-1)).toMatchObject({
      from: 'CONFIRMED',
      to: 'NEW',
      note: 'MOCK xato tasdiq',
      meta: { forced: true },
    });
    expect((await stockOf(pid(0))).reserved).toBe(0);
    const audit = await database.db
      .select()
      .from(s.auditLogs)
      .where(and(eq(s.auditLogs.action, 'ORDER_FORCE_STATUS'), eq(s.auditLogs.entityId, o.id)));
    expect(audit).toHaveLength(1);
  });

  it('/admin/orders: Kanban ro‘yxati, oxirgi harakat, filtrlar; diler — 403', async () => {
    const o = await create();
    await as(ADMIN, 'POST', `/orders/${o.id}/transition`, { to: 'CONFIRMED' });
    const res = await as(ADMIN, 'GET', `/admin/orders?q=${encodeURIComponent(o.number)}`);
    expect(res.statusCode, res.body).toBe(200);
    const list = adminOrderListSchema.parse(res.json());
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({
      id: o.id,
      status: 'CONFIRMED',
      agent: { name: 'MOCK Agent Jasur' },
      lastEvent: { to: 'CONFIRMED', actorName: 'MOCK Admin', actorRole: 'ADMIN' },
    });
    expect(list.agents.length).toBeGreaterThan(0);

    const byStatus = adminOrderListSchema.parse(
      (await as(ADMIN, 'GET', '/admin/orders?status=CANCELLED&view=all')).json(),
    );
    expect(byStatus.items.every((i) => i.status === 'CANCELLED')).toBe(true);
    const active = adminOrderListSchema.parse((await as(ADMIN, 'GET', '/admin/orders')).json());
    expect(active.items.some((i) => i.status === 'CANCELLED')).toBe(false);

    expect((await as(AGENT1, 'GET', '/admin/orders')).statusCode).toBe(403);
  });

  it('/admin/orders/:id: magazin qarzi/limiti, diler, qator qoldig‘i, ichki izoh', async () => {
    await setStock(pid(0), 500, 7);
    const o = await create();
    const qty = o.items[0]?.qtyPacks ?? 0;
    const note = await as(ADMIN, 'PATCH', `/admin/orders/${o.id}/note`, {
      note: 'MOCK qo‘ng‘iroq qilish',
    });
    expect(note.statusCode).toBe(204);
    const d = adminOrderDetailSchema.parse(
      (await as(ADMIN, 'GET', `/admin/orders/${o.id}`)).json(),
    );
    expect(d.agent?.name).toBe('MOCK Agent Jasur');
    expect(d.adminNote).toBe('MOCK qo‘ng‘iroq qilish');
    expect(d.stock[0]).toMatchObject({
      onHand: 500 * P,
      reserved: 7 * P,
      available: 493 * P,
      heldByOrder: 0,
    });
    expect(d.editable).toBe(true);
    expect(d.canForce).toBe(true);
    expect(d.shop.ordersCount).toBeGreaterThan(0);
    // Ichki izoh dilerga chiqmaydi, versiya o'zgarmaydi.
    const agentView = orderDetailSchema.parse((await as(AGENT1, 'GET', `/orders/${o.id}`)).json());
    expect(agentView.version).toBe(o.version);
    expect(JSON.stringify(agentView)).not.toContain('qo‘ng‘iroq qilish');

    await as(ADMIN, 'POST', `/orders/${o.id}/transition`, { to: 'CONFIRMED' });
    const after = adminOrderDetailSchema.parse(
      (await as(ADMIN, 'GET', `/admin/orders/${o.id}`)).json(),
    );
    expect(after.stock[0]).toMatchObject({
      reserved: (7 + qty) * P,
      heldByOrder: qty * P,
      available: 493 * P,
    });
    const mgr = adminOrderDetailSchema.parse(
      (await as(MANAGER, 'GET', `/admin/orders/${o.id}`)).json(),
    );
    expect(mgr.canForce).toBe(false);
  });
});
