import {
  agentConfigSchema,
  authTokenResponseSchema,
  catalogListSchema,
  firstDeliveryDay,
  orderDetailSchema,
  orderTrackingSchema,
  receiptSchema,
  shopListSchema,
  trackingLiveSchema,
  trackingReportSchema,
  trailSchema,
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
import { SEED_STAFF } from '../../db/seed-data';
import { ulid } from '../../lib/ulid';
import { prunePositions, trackingTick } from './service';

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const AGENT1 = phone('agent1');
const ADMIN = phone('admin');
const WAREHOUSE = phone('warehouse');
const COURIER1 = phone('courier1');
const AGENT2 = phone('agent2');
const OWNER = phone('owner');

describe.skipIf(!url)('Jonli kuzatuv (B15, MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  const tokens = new Map<string, string>();
  let cfg: AgentConfig;
  let shopId = '';
  let products: CatalogProduct[] = [];
  let delivery = '';
  let courier1 = '';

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
      ...(payload === undefined
        ? {}
        : Buffer.isBuffer(payload)
          ? { payload }
          : { payload: payload as Record<string, unknown> }),
    });

  const pid = (i: number) => products[i]?.id ?? '';
  const enough = (i: number) => Math.ceil(600_000 / (products[i]?.packPrice ?? 1));

  const move = async (p: string, id: string, body: Record<string, unknown>, version: number) =>
    as(p, 'POST', `/orders/${id}/transition`, body, { 'if-match': String(version) });

  const versionOf = async (id: string) => {
    const [o] = await database.db
      .select({ v: s.orders.version })
      .from(s.orders)
      .where(eq(s.orders.publicId, id));
    return o?.v ?? 0;
  };

  /** NEW → PICKING → READY → ASSIGNED (courier1). */
  const assigned = async (
    lines: { i: number; qty: number }[],
    paymentMethod: OrderCreate['paymentMethod'] = 'CASH',
  ): Promise<OrderDetail> => {
    const res = await as(AGENT1, 'POST', '/orders', {
      clientId: ulid(),
      shopId,
      items: lines.map((l) => ({ productId: pid(l.i), qtyPacks: l.qty })),
      deliveryDate: delivery,
      deliverySlot: cfg.deliverySlots[0] ?? '09:00-12:00',
      paymentMethod,
    } satisfies OrderCreate);
    expect(res.statusCode, res.body).toBe(201);
    const o = orderDetailSchema.parse(res.json());
    const pick = orderDetailSchema.parse(
      (await move(WAREHOUSE, o.id, { to: 'PICKING' }, o.version)).json(),
    );
    const r = await move(
      WAREHOUSE,
      o.id,
      {
        to: 'READY',
        items: pick.items.map((it) => ({ productId: it.productId, pickedQty: it.qtyPacks })),
      },
      pick.version,
    );
    expect(r.statusCode, r.body).toBe(200);
    const rd = orderDetailSchema.parse(r.json());
    const a = await as(WAREHOUSE, 'POST', `/orders/${o.id}/assign`, {
      courierId: courier1,
      version: rd.version,
    });
    expect(a.statusCode, a.body).toBe(200);
    return orderDetailSchema.parse((await as(ADMIN, 'GET', `/orders/${o.id}`)).json());
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-b15-')) }),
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
    const [u] = await database.db
      .select({ id: s.users.publicId })
      .from(s.users)
      .where(eq(s.users.phone, COURIER1));
    courier1 = u?.id ?? '';
    await database.db.update(s.stock).set({ onHand: 200, reserved: 0 });
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  /** Nuqta: buyurtma manzilidan `dLat` gradus shimolda (1e-3 ≈ 111 m). */
  const near = (o: OrderDetail, dLat: number) => ({
    lat: Number(((o.shop.lat ?? 41.3) + dLat).toFixed(6)),
    lng: o.shop.lng ?? 69.25,
  });

  const today = () => new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);

  it('«Dam» da: buyurtma ko‘rinadi, lekin qabul qilib bo‘lmaydi; joylashuv rad etiladi', async () => {
    await database.db
      .update(s.users)
      .set({ courierStatus: 'OFF', trackingConsentAt: null })
      .where(eq(s.users.phone, COURIER1));
    const o = await assigned([{ i: 0, qty: enough(0) }]);
    // Ko'rish va ro'yxat ishlaydi (bildirishnoma/ko'rish to'xtamaydi).
    expect((await as(COURIER1, 'GET', `/courier/orders/${o.id}`)).statusCode).toBe(200);
    const acc = await move(COURIER1, o.id, { to: 'ACCEPTED' }, o.version);
    expect(acc.statusCode).toBe(409);
    expect(acc.json()).toMatchObject({ error: { code: 'COURIER_OFF_DUTY' } });
    const way = await move(COURIER1, o.id, { to: 'ON_THE_WAY' }, o.version);
    expect(way.statusCode).toBe(409);
    const loc = await as(COURIER1, 'POST', '/courier/location', { lat: 41.3, lng: 69.25 });
    expect(loc.statusCode).toBe(409);
    expect(loc.json()).toMatchObject({ error: { code: 'COURIER_OFF_DUTY' } });

    const on = await as(COURIER1, 'PATCH', '/courier/status', { status: 'FREE', consent: true });
    expect(on.statusCode, on.body).toBe(200);
    const ok = await move(COURIER1, o.id, { to: 'ACCEPTED' }, o.version);
    expect(ok.statusCode, ok.body).toBe(200);
  });

  it('yo‘lda: nuqtalar, geofence (yaqinlashmoqda → yetib keldi), agent va chek kuzatuvi', async () => {
    await database.db.delete(s.courierLive);
    const o = await assigned([{ i: 1, qty: enough(1) }]);
    // Yo'lga chiqmaguncha kuzatuv yo'q.
    expect((await as(AGENT1, 'GET', `/orders/${o.id}/tracking`)).statusCode).toBe(404);
    await move(COURIER1, o.id, { to: 'ACCEPTED' }, o.version);
    const w = await move(COURIER1, o.id, { to: 'ON_THE_WAY' }, await versionOf(o.id));
    expect(w.statusCode, w.body).toBe(200);

    const t0 = Date.now() - 4 * 60_000;
    const send = (
      p: { lat: number; lng: number },
      dt: number,
      extra: Record<string, unknown> = {},
    ) => as(COURIER1, 'POST', '/courier/location', { ...p, t: t0 + dt, accuracyM: 8, ...extra });

    const far = await send(near(o, 0.03), 0); // ~3.3 km
    expect(far.json()).toEqual({ saved: true });
    // Hududdan tashqari (Moskva) va sakrash — tashlanadi.
    expect((await send({ lat: 55.75, lng: 37.61 }, 10_000)).json()).toEqual({
      saved: false,
      reason: 'OUT_OF_AREA',
    });
    expect((await send({ lat: 40.1, lng: 65.3 }, 12_000)).json()).toEqual({
      saved: false,
      reason: 'JUMP',
    });

    let tr = orderTrackingSchema.parse(
      (await as(AGENT1, 'GET', `/orders/${o.id}/tracking`)).json(),
    );
    expect(tr.stage).toBe('ON_THE_WAY');
    expect(tr.distanceM).toBeGreaterThan(3000);
    expect(tr.etaSec).toBeGreaterThan(0);
    expect(tr.courierName).toBe('MOCK Kuryer 1');

    expect((await send(near(o, 0.008), 60_000)).json()).toEqual({ saved: true }); // ~890 m
    tr = orderTrackingSchema.parse((await as(AGENT1, 'GET', `/orders/${o.id}/tracking`)).json());
    expect(tr.stage).toBe('APPROACHING');

    expect((await send(near(o, 0.001), 120_000)).json()).toEqual({ saved: true }); // ~110 m
    tr = orderTrackingSchema.parse((await as(AGENT1, 'GET', `/orders/${o.id}/tracking`)).json());
    expect(tr.stage).toBe('ARRIVED');
    expect(tr.arrivedAt).not.toBeNull();
    expect(tr.etaSec).toBe(0);
    // Yana kelsa ham "yetib keldi" bir marta yoziladi.
    await send(near(o, 0.0005), 140_000);

    const [ord] = await database.db
      .select({ id: s.orders.id })
      .from(s.orders)
      .where(eq(s.orders.publicId, o.id));
    const arrived = await database.db
      .select()
      .from(s.trackingAlerts)
      .where(
        and(
          eq(s.trackingAlerts.orderId, ord?.id ?? 0),
          eq(s.trackingAlerts.type, 'GEOFENCE_ARRIVED'),
        ),
      );
    expect(arrived).toHaveLength(1);
    const notes = await database.db
      .select({ type: s.notifications.type })
      .from(s.notifications)
      .where(eq(s.notifications.orderId, ord?.id ?? 0));
    // B16 dan buyon buyurtma hodisalari ham bor — faqat kuzatuv turlari tekshiriladi.
    expect(
      notes
        .map((n) => n.type)
        .filter((t) => t === 'COURIER_APPROACHING' || t === 'COURIER_ARRIVED')
        .sort(),
    ).toEqual(['COURIER_APPROACHING', 'COURIER_ARRIVED']);
    const pos = await database.db.select().from(s.positions);
    expect(pos.length).toBe(4);

    // Faqat o'z buyurtmasi: boshqa agent — 404; kuryer — 403; ombor (B51) va admin — 200.
    expect((await as(AGENT2, 'GET', `/orders/${o.id}/tracking`)).statusCode).toBe(404);
    expect((await as(COURIER1, 'GET', `/orders/${o.id}/tracking`)).statusCode).toBe(403);
    expect((await as(WAREHOUSE, 'GET', `/orders/${o.id}/tracking`)).statusCode).toBe(200);
    expect((await as(OWNER, 'GET', `/orders/${o.id}/tracking`)).statusCode).toBe(200);

    // Chek havolasi: faqat shu buyurtma.
    await as(ADMIN, 'PATCH', '/admin/settings/receipts', { enabledAgent: true });
    const rc = await as(AGENT1, 'POST', `/orders/${o.id}/receipts`, { kind: 'ORDER' });
    expect(rc.statusCode, rc.body).toBeLessThan(300);
    const code = receiptSchema.parse(rc.json()).code;
    const pub = await app.inject({
      method: 'GET',
      url: `/api/v1/public/receipts/${code}/tracking`,
    });
    expect(pub.statusCode, pub.body).toBe(200);
    expect(orderTrackingSchema.parse(pub.json()).destination.lat).toBe(o.shop.lat);
    const bad = await app.inject({
      method: 'GET',
      url: '/api/v1/public/receipts/0000000000/tracking',
    });
    expect(bad.statusCode).toBe(404);

    // Admin: jonli xarita
    const live = trackingLiveSchema.parse((await as(ADMIN, 'GET', '/admin/tracking/live')).json());
    const c1 = live.items.find((c) => c.id === courier1);
    expect(c1?.position?.source).toBe('PHONE');
    expect(c1?.tone).toBe('delivering');
    expect(c1?.orders.some((x) => x.id === o.id && x.status === 'ON_THE_WAY')).toBe(true);
    expect(live.alerts.some((a) => a.type === 'GEOFENCE_ARRIVED')).toBe(true);
    expect((await as(AGENT1, 'GET', '/admin/tracking/live')).statusCode).toBe(403);
    expect((await as(COURIER1, 'GET', '/admin/tracking/live')).statusCode).toBe(403);

    // Iz va hisobot
    const trail = trailSchema.parse(
      (await as(ADMIN, 'GET', `/admin/tracking/${courier1}/trail?date=${today()}`)).json(),
    );
    expect(trail.points.length).toBeGreaterThanOrEqual(2);
    expect(trail.distanceKm).toBeGreaterThan(2);
    const rep = trackingReportSchema.parse(
      (await as(ADMIN, 'GET', `/admin/tracking/report?from=${today()}&to=${today()}`)).json(),
    );
    expect(rep.items.find((i) => i.courierId === courier1)?.distanceKm).toBeGreaterThan(2);
    const tooLong = await as(ADMIN, 'GET', '/admin/tracking/report?from=2026-01-01&to=2026-03-01');
    expect(tooLong.statusCode).toBe(400);

    // Yetkazildi → kuzatuv yopiladi (404).
    const d = await move(
      COURIER1,
      o.id,
      { to: 'DELIVERED', cashCollected: o.total },
      await versionOf(o.id),
    );
    expect(d.statusCode, d.body).toBe(200);
    expect((await as(AGENT1, 'GET', `/orders/${o.id}/tracking`)).statusCode).toBe(404);
  });

  it('tezlik oshdi va signal yo‘qoldi — ogohlantirish; eski nuqtalar tozalanadi', async () => {
    await database.db.delete(s.trackingAlerts);
    await database.db.delete(s.courierLive);
    const o = await assigned([{ i: 2, qty: enough(2) }]);
    await move(COURIER1, o.id, { to: 'ACCEPTED' }, o.version);
    await move(COURIER1, o.id, { to: 'ON_THE_WAY' }, await versionOf(o.id));
    const fast = await as(COURIER1, 'POST', '/courier/location', {
      ...near(o, 0.05),
      speedKmh: 130,
      t: Date.now() - 60_000,
    });
    expect(fast.json()).toEqual({ saved: true });
    const types = async () =>
      (await database.db.select({ type: s.trackingAlerts.type }).from(s.trackingAlerts)).map(
        (a) => a.type,
      );
    expect(await types()).toContain('OVERSPEED');

    // 6 daqiqadan keyin signal yo'q.
    const later = new Date(Date.now() + 6 * 60_000);
    expect((await trackingTick(database.db, later)).lost).toBe(1);
    expect((await trackingTick(database.db, later)).lost).toBe(0);
    expect((await types()).filter((t) => t === 'SIGNAL_LOST')).toHaveLength(1);
    // Yangi nuqta — ochiq ogohlantirish yopiladi.
    await as(COURIER1, 'POST', '/courier/location', { ...near(o, 0.049), t: Date.now() });
    const open = await database.db
      .select({ resolvedAt: s.trackingAlerts.resolvedAt })
      .from(s.trackingAlerts)
      .where(eq(s.trackingAlerts.type, 'SIGNAL_LOST'));
    expect(open[0]?.resolvedAt).not.toBeNull();

    // 90 kundan eski nuqtalar o'chadi.
    const removed = await prunePositions(database.db, new Date(Date.now() + 91 * 86_400_000));
    expect(removed).toBeGreaterThan(0);
    expect(await database.db.select().from(s.positions)).toHaveLength(0);
  });
});
