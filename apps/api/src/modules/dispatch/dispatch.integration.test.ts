import {
  agentConfigSchema,
  authTokenResponseSchema,
  catalogListSchema,
  dispatchAssignResultSchema,
  dispatchBoardSchema,
  firstDeliveryDay,
  orderDetailSchema,
  shopListSchema,
  type AgentConfig,
  type CatalogProduct,
  type OrderCreate,
  type OrderDetail,
} from '@barff/shared';
import { eq } from 'drizzle-orm';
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

const OWNER = phone('owner');
const COURIER1 = phone('courier1');

describe.skipIf(!url)('Dispetcher (B13, MySQL)', () => {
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

  /** NEW → PICKING → READY (hamma qator yig'ilgan). */
  const ready = async (i: number): Promise<OrderDetail> => {
    const o = await create([{ productId: pid(i), qtyPacks: enough(i) }]);
    const pick = await move(WAREHOUSE, o.id, { to: 'PICKING' }, o.version);
    expect(pick.statusCode, pick.body).toBe(200);
    const p = orderDetailSchema.parse(pick.json());
    const r = await move(
      WAREHOUSE,
      o.id,
      {
        to: 'READY',
        items: p.items.map((it) => ({ productId: it.productId, pickedQty: it.qtyPacks })),
      },
      p.version,
    );
    expect(r.statusCode, r.body).toBe(200);
    return orderDetailSchema.parse(r.json());
  };

  const board = async () => {
    const res = await as(ADMIN, 'GET', `/admin/dispatch?date=${delivery}`);
    expect(res.statusCode, res.body).toBe(200);
    return dispatchBoardSchema.parse(res.json());
  };

  const tripCount = async () => (await database.db.select().from(s.deliveryTrips)).length;

  const versionOf = async (id: string) => {
    const [o] = await database.db
      .select({ v: s.orders.version })
      .from(s.orders)
      .where(eq(s.orders.publicId, id));
    return o?.v ?? 0;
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
      env: loadEnv({ NODE_ENV: 'test', UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-b13-')) }),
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
    // Toza boshlanish: ikki mahsulotda 100 dan.
    await database.db.update(s.stock).set({ onHand: 100 * MOCK_PACK_SIZE, reserved: 0 });
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  it('doska: tayyor buyurtmalar (xarita nuqtasi bilan), kuryerlar; RBAC', async () => {
    const a = await ready(0);
    const b = await board();
    const card = b.queue.find((o) => o.id === a.id);
    expect(card?.status).toBe('READY');
    expect(card?.lat).toBeGreaterThan(30);
    expect(card?.lng).toBeGreaterThan(50);
    expect(card?.totalPacks).toBe(enough(0));
    expect(card?.courierId).toBeNull();
    expect(b.couriers.map((c) => c.id)).toEqual(expect.arrayContaining([courier1, courier2]));

    expect((await as(OWNER, 'GET', `/admin/dispatch?date=${delivery}`)).statusCode).toBe(200);
    expect((await as(AGENT1, 'GET', `/admin/dispatch?date=${delivery}`)).statusCode).toBe(403);
    expect((await as(WAREHOUSE, 'GET', `/admin/dispatch?date=${delivery}`)).statusCode).toBe(403);
    expect((await as(COURIER1, 'GET', '/admin/couriers')).statusCode).toBe(403);
    expect((await as(MANAGER, 'GET', '/admin/couriers')).statusCode).toBe(200);
    expect((await as(ADMIN, 'GET', '/admin/dispatch?date=bugun')).statusCode).toBe(400);
    expect(
      (
        await as(AGENT1, 'POST', '/admin/dispatch/assign', {
          courierId: courier1,
          orders: [{ id: a.id, version: a.version }],
        })
      ).statusCode,
    ).toBe(403);
  });

  it('bir nechta buyurtma bitta reysga; eskirgan versiya — `failed`, qolganlari o‘tadi', async () => {
    await database.db.delete(s.deliveryTrips);
    const before = await board();
    const old = before.queue.filter((o) => o.status === 'READY');
    const x = await ready(1);
    const y = await ready(0);
    const res = await as(ADMIN, 'POST', '/admin/dispatch/assign', {
      courierId: courier1,
      orders: [
        { id: x.id, version: x.version },
        { id: y.id, version: y.version },
        ...old.map((o) => ({ id: o.id, version: o.version + 5 })),
      ],
    });
    expect(res.statusCode, res.body).toBe(200);
    const r = dispatchAssignResultSchema.parse(res.json());
    expect(r.assigned).toEqual([x.id, y.id]);
    expect(r.failed.map((f) => f.code)).toEqual(old.map(() => 'VERSION_CONFLICT'));
    expect(r.tripId).not.toBeNull();
    expect(await tripCount()).toBe(1);

    const b = await board();
    expect(b.queue.some((o) => o.id === x.id || o.id === y.id)).toBe(false);
    const trip = b.trips.find((t) => t.id === r.tripId);
    expect(trip?.courierId).toBe(courier1);
    expect(trip?.status).toBe('PLANNED');
    expect(trip?.orders.map((o) => o.id).sort()).toEqual([x.id, y.id].sort());
    expect(trip?.cashToCollect).toBe(x.total + y.total);
    expect(trip?.totalPacks).toBe(enough(1) + enough(0));
    const c1 = b.couriers.find((c) => c.id === courier1);
    expect(c1?.activeOrders).toBeGreaterThanOrEqual(2);

    // Yana biriktirish — o'sha reysning o'ziga qo'shiladi
    const z = await ready(1);
    const one = await as(WAREHOUSE, 'POST', `/orders/${z.id}/assign`, {
      courierId: courier1,
      version: z.version,
    });
    expect(one.statusCode, one.body).toBe(200);
    expect(dispatchAssignResultSchema.parse(one.json()).tripId).toBe(r.tripId);
    expect(await tripCount()).toBe(1);

    // Kuryerni almashtirish: yangi reys; eski reysda qolganlari saqlanadi
    const swap = await as(ADMIN, 'POST', `/orders/${z.id}/assign`, {
      courierId: courier2,
      version: await versionOf(z.id),
    });
    expect(swap.statusCode, swap.body).toBe(200);
    const t2 = dispatchAssignResultSchema.parse(swap.json()).tripId;
    expect(t2).not.toBe(r.tripId);
    expect(await tripCount()).toBe(2);
    const events = orderDetailSchema.parse(
      (await as(ADMIN, 'GET', `/orders/${z.id}`)).json(),
    ).events;
    expect(events.at(-1)?.to).toBe('ASSIGNED');

    // Xuddi shu kuryerga qayta — 400; eskirgan versiya — 409; noto'g'ri kuryer — 400
    const same = await as(ADMIN, 'POST', `/orders/${z.id}/assign`, {
      courierId: courier2,
      version: await versionOf(z.id),
    });
    expect(same.statusCode).toBe(400);
    const stale = await as(ADMIN, 'POST', `/orders/${z.id}/assign`, {
      courierId: courier1,
      version: 1,
    });
    expect(stale.statusCode).toBe(409);
    const bad = await as(ADMIN, 'POST', `/orders/${z.id}/assign`, {
      courierId: ulid(),
      version: await versionOf(z.id),
    });
    expect(bad.statusCode).toBe(400);

    // Kuryerdan qaytarib olish: reys bo'shab qolsa o'chiriladi
    const back = await move(ADMIN, z.id, { to: 'READY' }, await versionOf(z.id));
    expect(back.statusCode, back.body).toBe(200);
    expect(await tripCount()).toBe(1);
    const [row] = await database.db
      .select({ tripId: s.orders.tripId, courierId: s.orders.courierId })
      .from(s.orders)
      .where(eq(s.orders.publicId, z.id));
    expect(row).toEqual({ tripId: null, courierId: null });
  });

  it('yetkazilmay qaytgan (FAILED): qayta yuborilmaguncha berilmaydi; keyin ombor bir so‘rovda READY → ASSIGNED (B101)', async () => {
    const f = await ready(0);
    await database.db
      .update(s.orders)
      .set({ status: 'FAILED', version: f.version + 1 })
      .where(eq(s.orders.publicId, f.id));
    const b = await board();
    expect(b.queue.find((o) => o.id === f.id)?.status).toBe('FAILED');
    const early = await as(WAREHOUSE, 'POST', `/orders/${f.id}/assign`, {
      courierId: courier2,
      version: f.version + 1,
    });
    expect(early.statusCode, early.body).toBe(409);
    const re = await as(ADMIN, 'POST', `/orders/${f.id}/reschedule`, { deliveryDate: delivery });
    expect(re.statusCode, re.body).toBe(200);
    const v = orderDetailSchema.parse(re.json()).version;
    // "Tayyor" — faqat ombor: menejer ham bera olmaydi.
    const mgr = await as(MANAGER, 'POST', `/orders/${f.id}/assign`, {
      courierId: courier2,
      version: v,
    });
    expect(mgr.statusCode, mgr.body).toBe(409);
    const res = await as(WAREHOUSE, 'POST', `/orders/${f.id}/assign`, {
      courierId: courier2,
      version: v,
    });
    expect(res.statusCode, res.body).toBe(200);
    const d = orderDetailSchema.parse((await as(ADMIN, 'GET', `/orders/${f.id}`)).json());
    expect(d.status).toBe('ASSIGNED');
    expect(d.events.slice(-2).map((e) => e.to)).toEqual(['READY', 'ASSIGNED']);
  });

  it('kiritish tekshiruvi: bo‘sh ro‘yxat, takror, 30 dan ko‘p — 400', async () => {
    const a = await ready(1);
    const post = (orders: unknown) =>
      as(ADMIN, 'POST', '/admin/dispatch/assign', { courierId: courier1, orders });
    expect((await post([])).statusCode).toBe(400);
    expect(
      (
        await post([
          { id: a.id, version: a.version },
          { id: a.id, version: a.version },
        ])
      ).statusCode,
    ).toBe(400);
    expect(
      (await post(Array.from({ length: 31 }, () => ({ id: ulid(), version: 1 })))).statusCode,
    ).toBe(400);
  });
});
