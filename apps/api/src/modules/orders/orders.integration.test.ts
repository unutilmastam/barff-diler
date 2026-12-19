import {
  agentConfigSchema,
  bonusReportSchema,
  agentHomeSchema,
  agentStatsSchema,
  apiErrorSchema,
  authTokenResponseSchema,
  catalogListSchema,
  firstDeliveryDay,
  frequentProductsSchema,
  invoiceListSchema,
  invoiceRegisterSchema,
  analyticsSchema,
  orderDetailSchema,
  orderListSchema,
  publicReceiptSchema,
  receiptSchema,
  receiptSettingsSchema,
  shopListSchema,
  syncSchema,
  type AgentConfig,
  type CatalogProduct,
  type OrderCreate,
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
import { SEED_STAFF } from '../../db/seed-data';
import { ulid } from '../../lib/ulid';

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const AGENT1 = phone('agent1');
const AGENT2 = phone('agent2');
const ADMIN = phone('admin');
const WAREHOUSE = phone('warehouse');

describe.skipIf(!url)('Buyurtmalar API (MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  const tokens = new Map<string, string>();
  let cfg: AgentConfig;
  let shopId = '';
  let shop2Id = '';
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
    method: 'GET' | 'POST' | 'PATCH' | 'PUT',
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

  /** Minimal summadan (500 000) oshadigan buyurtma. */
  const body = (over: Partial<OrderCreate> = {}): OrderCreate => ({
    clientId: ulid(),
    shopId,
    items: [
      { productId: pid(0), qtyPacks: Math.ceil(600_000 / price(0)) },
      { productId: pid(1), qtyPacks: 1 },
    ],
    deliveryDate: delivery,
    deliverySlot: cfg.deliverySlots[0] ?? '09:00-12:00',
    paymentMethod: 'CASH',
    ...over,
  });

  const create = async (over: Partial<OrderCreate> = {}, who = AGENT1) => {
    const res = await as(who, 'POST', '/orders', body(over));
    expect(res.statusCode, res.body).toBe(201);
    return orderDetailSchema.parse(res.json());
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-orders-')) }),
      database: createDatabase(url ?? ''),
    });
    await app.ready();

    cfg = agentConfigSchema.parse((await as(AGENT1, 'GET', '/agent/config')).json());
    delivery = firstDeliveryDay(new Date(), cfg) ?? '';
    const shops = shopListSchema.parse((await as(AGENT1, 'GET', '/shops?sort=name')).json());
    shopId = shops.items.find((x) => x.name === 'MOCK Mehrob market')?.id ?? '';
    shop2Id = shops.items.find((x) => x.name === "MOCK Baraka do'koni")?.id ?? '';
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

  it('config: yetkazish oynalari, cutoff, chiplar', () => {
    expect(cfg.deliverySlots.length).toBeGreaterThan(0);
    expect(cfg.orderCutoffTime).toBe('17:00');
    expect(cfg.minOrderAmount).toBe(500_000);
    expect(cfg.offlinePricePolicy).toBe('current');
    expect(cfg.commentChips).toContain('Ertalab');
  });

  it('yaratish: BRF raqam, narx muzlatiladi, NEW hodisasi, faoliyat jurnali', async () => {
    const o = await create({ createdLat: 38.2673, createdLng: 67.8982, comment: '  Ertalab ' });
    expect(o.number).toMatch(/^BRF-\d{6}-\d{4}$/);
    expect(o.status).toBe('NEW');
    expect(o.comment).toBe('Ertalab');
    expect(o.items[0]?.unitPrice).toBe(price(0));
    expect(o.total).toBe(o.items.reduce((a, i) => a + i.lineTotal, 0));
    expect(o.events).toHaveLength(1);
    expect(o.events[0]?.to).toBe('NEW');
    // GPS masofasi va "uzoqda" belgisi dilerga ko'rinmaydi.
    expect(JSON.stringify(o.events)).not.toContain('distanceM');
    expect(o.canEdit).toBe(true);
    expect(o.allowedTransitions).toContain('CANCELLED');

    const [row] = await database.db.select().from(s.orders).where(eq(s.orders.publicId, o.id));
    expect(row?.createdDistanceM).toBeLessThan(50);
    const log = await database.db
      .select()
      .from(s.activityLog)
      .where(eq(s.activityLog.entityId, o.id));
    expect(log.map((l) => l.action)).toEqual(['ORDER_CREATED']);

    // Admin masofani ko'radi.
    const adm = orderDetailSchema.parse((await as(ADMIN, 'GET', `/orders/${o.id}`)).json());
    expect(JSON.stringify(adm.events)).toContain('distanceM');

    // Narx keyin o'zgarsa ham buyurtmadagi narx o'zgarmaydi.
    const next = await create();
    const seqA = Number(o.number.slice(-4));
    const seqB = Number(next.number.slice(-4));
    expect(seqB).toBe(seqA + 1);
  });

  it('dona: blok + dona, ortiqcha dona blokka aylanadi, summa dona narxida', async () => {
    const size = products[1]?.packSize ?? 1;
    const piece = Math.round(price(1) / size);
    const o = await create({
      items: [
        { productId: pid(0), qtyPacks: Math.ceil(600_000 / price(0)) },
        // 1 blok + (blok + 3) dona → 2 blok + 3 dona
        { productId: pid(1), qtyPacks: 1, qtyLoose: size + 3 },
      ],
    });
    const line = o.items.find((i) => i.productId === pid(1));
    expect(line).toMatchObject({ qtyPacks: 2, qtyLoose: 3 });
    expect(line?.lineTotal).toBe(2 * price(1) + 3 * piece);
    const zero = await as(
      AGENT1,
      'POST',
      '/orders',
      body({ items: [{ productId: pid(0), qtyPacks: 0, qtyLoose: 0 }] }),
    );
    expect(zero.statusCode).toBe(400);
  });

  it('idempotentlik: bir xil clientId — bitta buyurtma (200); boshqa diler — 409', async () => {
    const b = body();
    const first = await as(AGENT1, 'POST', '/orders', b, { 'idempotency-key': b.clientId });
    expect(first.statusCode, first.body).toBe(201);
    const again = await as(AGENT1, 'POST', '/orders', b, { 'idempotency-key': b.clientId });
    expect(again.statusCode).toBe(200);
    expect(orderDetailSchema.parse(again.json()).id).toBe(orderDetailSchema.parse(first.json()).id);
    const count = await database.db
      .select()
      .from(s.orders)
      .where(eq(s.orders.clientId, b.clientId));
    expect(count).toHaveLength(1);

    const other = await as(AGENT2, 'POST', '/orders', b);
    expect(other.statusCode).toBe(409);

    const mismatch = await as(AGENT1, 'POST', '/orders', body(), { 'idempotency-key': ulid() });
    expect(mismatch.statusCode).toBe(400);
  });

  it('minimal summa, mahsulot, sana va to‘lov qoidalari', async () => {
    const small = await as(
      AGENT1,
      'POST',
      '/orders',
      body({ items: [{ productId: pid(1), qtyPacks: 1 }] }),
    );
    expect(small.statusCode).toBe(422);
    expect(apiErrorSchema.parse(small.json()).error.code).toBe('ORDER_BELOW_MINIMUM');

    const unknown = await as(
      AGENT1,
      'POST',
      '/orders',
      body({ items: [{ productId: ulid(), qtyPacks: 100 }] }),
    );
    expect(unknown.statusCode).toBe(422);
    expect(apiErrorSchema.parse(unknown.json()).error.code).toBe('PRODUCT_UNAVAILABLE');

    const past = await as(AGENT1, 'POST', '/orders', body({ deliveryDate: '2020-01-01' }));
    expect(past.statusCode).toBe(422);
    expect(apiErrorSchema.parse(past.json()).error.code).toBe('DELIVERY_DATE_UNAVAILABLE');

    const dup = await as(
      AGENT1,
      'POST',
      '/orders',
      body({
        items: [
          { productId: pid(0), qtyPacks: 1 },
          { productId: pid(0), qtyPacks: 2 },
        ],
      }),
    );
    expect(dup.statusCode).toBe(400);

    const wh = await as(WAREHOUSE, 'POST', '/orders', body());
    expect(wh.statusCode).toBe(403);
  });

  it('qarz limiti: nasiya kutilayotganlar bilan hisoblanadi', async () => {
    await database.db
      .update(s.shops)
      .set({ creditLimit: 1_000_000, balance: -300_000 })
      .where(eq(s.shops.publicId, shop2Id));
    const items = [{ productId: pid(0), qtyPacks: Math.ceil(600_000 / price(0)) }];
    const ok = await as(
      AGENT1,
      'POST',
      '/orders',
      body({ shopId: shop2Id, items, paymentMethod: 'CREDIT' }),
    );
    // 600k+ ≤ 1 000 000 − 300 000? Agar narx tufayli oshsa, 422 — ikkalasi ham to'g'ri.
    const total = Math.ceil(600_000 / price(0)) * price(0);
    if (total <= 700_000) {
      expect(ok.statusCode, ok.body).toBe(201);
      const second = await as(
        AGENT1,
        'POST',
        '/orders',
        body({ shopId: shop2Id, items, paymentMethod: 'CREDIT' }),
      );
      expect(second.statusCode).toBe(422);
      expect(apiErrorSchema.parse(second.json()).error.code).toBe('CREDIT_LIMIT_EXCEEDED');
    } else {
      expect(ok.statusCode).toBe(422);
      expect(apiErrorSchema.parse(ok.json()).error.code).toBe('CREDIT_LIMIT_EXCEEDED');
    }
    // Naqd — limitga bog'liq emas.
    const cash = await as(AGENT1, 'POST', '/orders', body({ shopId: shop2Id, items }));
    expect(cash.statusCode, cash.body).toBe(201);
  });

  it('B40: qisman to‘lov — yarmi hozir (naqd), qolgani qarz; karta to‘liq; ortiqcha — 400', async () => {
    const shopRow = async () =>
      (
        await database.db
          .select({ id: s.shops.id, balance: s.shops.balance })
          .from(s.shops)
          .where(eq(s.shops.publicId, shopId))
      )[0];
    await database.db
      .update(s.shops)
      .set({ creditLimit: 100_000_000, creditBlocked: false })
      .where(eq(s.shops.publicId, shopId));
    const before = (await shopRow())?.balance ?? 0;

    const probe = await create();
    const half = Math.floor(probe.total / 2);
    const o = await create({ paymentMethod: 'CREDIT', prepaid: { method: 'CASH', amount: half } });
    expect(o.paidAmount).toBe(half);
    expect(o.paymentStatus).toBe('PARTIAL');
    expect(o.events[0]?.meta?.prepaid).toEqual({ method: 'CASH', amount: half });
    expect((await shopRow())?.balance).toBe(before + half);
    const [row] = await database.db
      .select({ id: s.orders.id })
      .from(s.orders)
      .where(eq(s.orders.publicId, o.id));
    const ledger = await database.db
      .select({ type: s.ledgerEntries.type, amount: s.ledgerEntries.amount })
      .from(s.ledgerEntries)
      .where(eq(s.ledgerEntries.orderId, row?.id ?? 0));
    expect(ledger).toEqual([{ type: 'PAYMENT_CASH', amount: half }]);

    const card = await create({ prepaid: { method: 'CARD', amount: probe.total } });
    expect(card.paymentStatus).toBe('PAID');
    expect(card.paidAmount).toBe(probe.total);

    const over = await as(
      AGENT1,
      'POST',
      '/orders',
      body({ prepaid: { method: 'CASH', amount: probe.total + 1 } }),
    );
    expect(over.statusCode).toBe(400);
  });

  it('offline: shopClientId, offlineCreatedAt, narx farqi qayd etiladi', async () => {
    const clientId = ulid();
    const shopRes = await as(AGENT1, 'POST', '/shops', {
      name: 'Offline Yangi',
      ownerFullName: 'Sardor Aliyev',
      ownerPhone: '+998931234567',
      addressText: "Denov, Sharq ko'chasi, 3-uy",
      lat: 38.29,
      lng: 67.92,
      geoPrecision: 'exact',
      clientId,
      force: true,
    });
    expect(shopRes.statusCode, shopRes.body).toBe(201);
    const takenAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const res = await as(
      AGENT1,
      'POST',
      '/orders',
      body({
        shopId: undefined,
        shopClientId: clientId,
        offlineCreatedAt: takenAt,
        items: [
          {
            productId: pid(0),
            qtyPacks: Math.ceil(600_000 / price(0)),
            expectedUnitPrice: price(0) - 1000,
          },
        ],
      }),
    );
    expect(res.statusCode, res.body).toBe(201);
    const o = orderDetailSchema.parse(res.json());
    expect(o.offlineCreatedAt).toBe(takenAt);
    // Siyosat `current` — joriy narx, farq ko'rsatiladi.
    expect(o.items[0]?.unitPrice).toBe(price(0));
    expect(o.priceChanges).toEqual([
      { productId: pid(0), expected: price(0) - 1000, actual: price(0) },
    ]);
    const log = await database.db
      .select()
      .from(s.activityLog)
      .where(eq(s.activityLog.action, 'SHOP_CREATED'));
    expect(log.some((l) => l.summary === 'Offline Yangi')).toBe(true);

    // 72 soatdan eski qurilma vaqti ishonchsiz — e'tiborga olinmaydi, buyurtma yo'qolmaydi.
    const tooOld = await as(
      AGENT1,
      'POST',
      '/orders',
      body({ offlineCreatedAt: new Date(Date.now() - 100 * 3600_000).toISOString() }),
    );
    expect(tooOld.statusCode, tooOld.body).toBe(201);
    expect(orderDetailSchema.parse(tooOld.json()).offlineCreatedAt).toBeNull();
  });

  it('tahrir (NEW, versiya) va bekor qilish; boshqa diler ko‘rmaydi', async () => {
    const o = await create();
    const upd = await as(AGENT1, 'PATCH', `/orders/${o.id}`, {
      items: [{ productId: pid(0), qtyPacks: Math.ceil(700_000 / price(0)) }],
      deliveryDate: o.deliveryDate,
      deliverySlot: o.deliverySlot,
      paymentMethod: 'TRANSFER',
      version: o.version,
    });
    expect(upd.statusCode, upd.body).toBe(200);
    const u = orderDetailSchema.parse(upd.json());
    expect(u.items).toHaveLength(1);
    expect(u.paymentMethod).toBe('TRANSFER');
    expect(u.version).toBe(o.version + 1);

    const stale = await as(AGENT1, 'PATCH', `/orders/${o.id}`, {
      items: [{ productId: pid(0), qtyPacks: Math.ceil(700_000 / price(0)) }],
      deliveryDate: o.deliveryDate,
      deliverySlot: o.deliverySlot,
      paymentMethod: 'CASH',
      version: o.version,
    });
    expect(stale.statusCode).toBe(409);

    expect((await as(AGENT2, 'GET', `/orders/${o.id}`)).statusCode).toBe(404);

    const cancel = await as(AGENT1, 'POST', `/orders/${o.id}/transition`, { to: 'CANCELLED' });
    expect(cancel.statusCode, cancel.body).toBe(200);
    const c = orderDetailSchema.parse(cancel.json());
    expect(c.status).toBe('CANCELLED');
    expect(c.canEdit).toBe(false);
    expect(c.events.map((e) => e.to)).toEqual(['NEW', 'NEW', 'CANCELLED']);

    const bad = await as(AGENT1, 'POST', `/orders/${o.id}/transition`, { to: 'PICKING' });
    expect(bad.statusCode).toBe(409);
  });

  it('PICK_ISSUE: diler "davom ettirish" (PICK_ISSUE → PICKING)', async () => {
    const o = await create();
    await database.db
      .update(s.orders)
      .set({ status: 'PICK_ISSUE' })
      .where(eq(s.orders.publicId, o.id));
    const res = await as(AGENT1, 'POST', `/orders/${o.id}/transition`, { to: 'PICKING' });
    expect(res.statusCode, res.body).toBe(200);
    expect(orderDetailSchema.parse(res.json()).status).toBe('PICKING');
  });

  it('bosh ekran, buyurtmalarim, statistika, sync, ko‘p olinganlar', async () => {
    const homeRes = await as(AGENT1, 'GET', '/agent/home?lat=38.2672&lng=67.8981');
    expect(homeRes.statusCode, homeRes.body).toBe(200);
    const home = agentHomeSchema.parse(homeRes.json());
    expect(home.today.orders).toBeGreaterThan(0);
    expect(home.active.length).toBeLessThanOrEqual(5);
    expect(home.activeCount).toBeGreaterThanOrEqual(home.active.length);
    expect(home.nearby[0]?.name).toBe('MOCK Mehrob market');
    // B41: kecha va 7 kunlik qatorlar.
    expect(home.yesterday).toBeDefined();
    expect(home.days).toHaveLength(7);
    expect(home.days.at(-1)?.orders).toBe(home.today.orders);
    expect(home.days.at(-1)?.amount).toBe(home.today.amount);

    const all = orderListSchema.parse((await as(AGENT1, 'GET', '/agent/orders?tab=all')).json());
    expect(all.total).toBeGreaterThan(3);
    const cancelled = orderListSchema.parse(
      (await as(AGENT1, 'GET', '/agent/orders?status=CANCELLED')).json(),
    );
    expect(cancelled.items.every((i) => i.status === 'CANCELLED')).toBe(true);
    const byShop = orderListSchema.parse(
      (await as(AGENT1, 'GET', `/agent/orders?shopId=${shop2Id}`)).json(),
    );
    expect(byShop.items.every((i) => i.shopId === shop2Id)).toBe(true);
    const other = orderListSchema.parse((await as(AGENT2, 'GET', '/agent/orders')).json());
    expect(other.total).toBe(0);

    const stats = agentStatsSchema.parse(
      (await as(AGENT1, 'GET', '/agent/stats?period=week')).json(),
    );
    expect(stats.days).toHaveLength(7);
    expect(stats.days.at(-1)?.orders).toBe(stats.orders);

    const sync = syncSchema.parse((await as(AGENT1, 'GET', '/sync')).json());
    expect(sync.shops.length).toBeGreaterThan(0);
    expect(sync.config.minOrderAmount).toBe(500_000);
    const later = syncSchema.parse(
      (await as(AGENT1, 'GET', `/sync?since=${encodeURIComponent(sync.serverTime)}`)).json(),
    );
    expect(later.orders).toHaveLength(0);

    const freq = frequentProductsSchema.parse(
      (await as(AGENT1, 'GET', `/shops/${shopId}/frequent-products`)).json(),
    );
    expect(freq.productIds[0]).toBe(pid(0));
    expect(freq.lastOrder?.items.length).toBeGreaterThan(0);
  });

  it('chek: o‘chirilgan bo‘lsa 403; yoqilganda snapshot, havola, ommaviy sahifa', async () => {
    const o = await create();
    // B43: standart yoqiq — admin o'chirsa 403.
    expect(
      (await as(ADMIN, 'PATCH', '/admin/settings/receipts', { enabledAgent: false })).statusCode,
    ).toBe(200);
    const off = await as(AGENT1, 'POST', `/orders/${o.id}/receipts`, { kind: 'ORDER' });
    expect(off.statusCode).toBe(403);

    // Faqat ADMIN yoqadi (docs/14 §5).
    expect(
      (await as(AGENT1, 'PATCH', '/admin/settings/receipts', { enabledAgent: true })).statusCode,
    ).toBe(403);
    const set = await as(ADMIN, 'PATCH', '/admin/settings/receipts', {
      enabledAgent: true,
      phone: '+998 90 123 45 67',
      defaultWidth: 80,
    });
    expect(set.statusCode, set.body).toBe(200);
    expect(receiptSettingsSchema.parse(set.json())).toEqual({
      enabledAgent: true,
      enabledCourier: true,
      phone: '+998 90 123 45 67',
      footerText: 'Rahmat!',
      defaultWidth: 80,
    });
    const res = await as(AGENT1, 'POST', `/orders/${o.id}/receipts`, { kind: 'ORDER' });
    expect(res.statusCode, res.body).toBe(201);
    const r = receiptSchema.parse(res.json());
    expect(r.path).toBe(`/c/${r.code}`);
    expect(r.snapshot.orderNumber).toBe(o.number);
    expect(r.snapshot.total).toBe(o.total);
    expect(r.snapshot.footerText).toBe('Rahmat!');
    expect(r.snapshot.company.phone).toBe('+998 90 123 45 67');

    const again = await as(AGENT1, 'POST', `/orders/${o.id}/receipts`, { kind: 'ORDER' });
    expect(again.statusCode).toBe(200);
    expect(receiptSchema.parse(again.json()).code).toBe(r.code);

    const printed = await as(AGENT1, 'POST', `/receipts/${r.id}/printed`, { method: 'LINK' });
    expect(printed.statusCode).toBe(204);

    const pub = await app.inject({ method: 'GET', url: `/api/v1/public/receipts/${r.code}` });
    expect(pub.statusCode, pub.body).toBe(200);
    const p = publicReceiptSchema.parse(pub.json());
    expect(p.status).toBe('NEW');
    expect(pub.body).not.toContain('createdLat');
    expect(pub.headers['x-robots-tag']).toBe('noindex');

    const missing = await app.inject({ method: 'GET', url: '/api/v1/public/receipts/0000000000' });
    expect(missing.statusCode).toBe(404);

    const detail = orderDetailSchema.parse((await as(AGENT1, 'GET', `/orders/${o.id}`)).json());
    expect(detail.receiptCode).toBe(r.code);
  });

  describe('B71: daftardan kiritish', () => {
    const shopRow = async () =>
      (
        await database.db
          .select({ balance: s.shops.balance, id: s.shops.id })
          .from(s.shops)
          .where(eq(s.shops.publicId, shopId))
      )[0];
    const ledgerBody = (over: Record<string, unknown> = {}) => ({
      clientId: ulid(),
      shopId,
      soldOn: '2026-12-01',
      items: [{ productId: pid(0), qtyPacks: 2 }],
      paymentMethod: 'CREDIT',
      ...over,
    });

    it('qarz + qisman to‘lov: DELIVERED, sana, qarz jurnali, qoldiq va xodim naqdi o‘zgarmaydi', async () => {
      const before = (await shopRow())?.balance ?? 0;
      const stockBefore = await database.db.select().from(s.stockMovements);
      const heldCash = async () =>
        JSON.stringify((await as(ADMIN, 'GET', '/admin/staff-cash')).json());
      const heldBefore = await heldCash();
      const total = price(0) * 2;
      const res = await as(
        AGENT1,
        'POST',
        '/orders/ledger',
        ledgerBody({ prepaid: { method: 'CASH', amount: 1000 } }),
      );
      expect(res.statusCode, res.body).toBe(201);
      const o = orderDetailSchema.parse(res.json());
      expect(o.status).toBe('DELIVERED');
      expect(o.source).toBe('LEDGER');
      expect(o.number).toMatch(/^BRF-261201-/);
      expect(o.deliveryDate).toBe('2026-12-01');
      expect(o.createdAt).toBe('2026-12-01T07:00:00.000Z');
      expect(o.paidAmount).toBe(1000);
      expect(o.paymentStatus).toBe('PARTIAL');
      expect(o.events.map((e) => [e.from, e.to])).toEqual([
        [null, 'NEW'],
        ['NEW', 'DELIVERED'],
      ]);
      expect((await shopRow())?.balance).toBe(before + 1000 - total);
      const [row] = await database.db
        .select({ id: s.orders.id })
        .from(s.orders)
        .where(eq(s.orders.publicId, o.id));
      const ledger = await database.db
        .select({ type: s.ledgerEntries.type, amount: s.ledgerEntries.amount })
        .from(s.ledgerEntries)
        .where(eq(s.ledgerEntries.orderId, row?.id ?? 0));
      expect(ledger).toEqual([
        { type: 'ORDER_DEBIT', amount: -total },
        { type: 'PAYMENT_CASH', amount: 1000 },
      ]);
      expect(await database.db.select().from(s.stockMovements)).toHaveLength(stockBefore.length);
      // Daftar puli agent qo'lidagi naqdga qo'shilmaydi.
      expect(await heldCash()).toBe(heldBefore);
      // Takror yuborish — o'sha buyurtma.
      const again = await as(AGENT1, 'POST', '/orders/ledger', {
        ...ledgerBody({ prepaid: { method: 'CASH', amount: 1000 } }),
        clientId: (
          await database.db
            .select({ c: s.orders.clientId })
            .from(s.orders)
            .where(eq(s.orders.publicId, o.id))
        )[0]?.c,
      });
      expect(again.statusCode).toBe(200);
    });

    it('naqd — to‘liq to‘langan, balans o‘zgarmaydi', async () => {
      const before = (await shopRow())?.balance ?? 0;
      const res = await as(AGENT1, 'POST', '/orders/ledger', ledgerBody({ paymentMethod: 'CASH' }));
      expect(res.statusCode, res.body).toBe(201);
      const o = orderDetailSchema.parse(res.json());
      expect(o.paymentStatus).toBe('PAID');
      expect((await shopRow())?.balance).toBe(before);
    });

    it('rad: kelajak sana, naqdda prepaid, admin/omborchi', async () => {
      const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
      expect(
        (await as(AGENT1, 'POST', '/orders/ledger', ledgerBody({ soldOn: future }))).statusCode,
      ).toBe(400);
      expect(
        (
          await as(
            AGENT1,
            'POST',
            '/orders/ledger',
            ledgerBody({ paymentMethod: 'CASH', prepaid: { method: 'CASH', amount: 1 } }),
          )
        ).statusCode,
      ).toBe(400);
      expect((await as(ADMIN, 'POST', '/orders/ledger', ledgerBody())).statusCode).toBe(403);
      expect((await as(WAREHOUSE, 'POST', '/orders/ledger', ledgerBody())).statusCode).toBe(403);
    });
  });

  describe('B75: bonus (N blokka M blok)', () => {
    const on = { enabled: true, everyPacks: 10, bonusPacks: 1 };
    const off = { ...on, enabled: false };
    const rule = { product: on, order: off };

    it('admin qoidani saqlaydi, agent config da ko‘rinadi; agent saqlay olmaydi', async () => {
      expect((await as(AGENT1, 'PUT', '/admin/settings/bonus', rule)).statusCode).toBe(403);
      const res = await as(ADMIN, 'PUT', '/admin/settings/bonus', rule);
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toEqual(rule);
      const c = agentConfigSchema.parse((await as(AGENT1, 'GET', '/agent/config')).json());
      expect(c.bonus).toEqual(rule);
    });

    it('applyBonus: har mahsulotga floor(qty/10)×1 bepul qator; summa o‘zgarmaydi', async () => {
      await as(ADMIN, 'PUT', '/admin/settings/bonus', rule);
      const o = await create({
        items: [
          { productId: pid(0), qtyPacks: 23 },
          { productId: pid(1), qtyPacks: 9 },
        ],
        applyBonus: true,
      });
      const paid = o.items.filter((i) => !i.isBonus);
      const bonus = o.items.filter((i) => i.isBonus);
      expect(bonus).toHaveLength(1);
      expect(bonus[0]).toMatchObject({
        productId: pid(0),
        qtyPacks: 2,
        unitPrice: 0,
        lineTotal: 0,
      });
      expect(o.total).toBe(paid.reduce((a, i) => a + i.lineTotal, 0));
      expect(o.total).toBe(price(0) * 23 + price(1) * 9);

      // Tahrir: miqdor o'zgarsa bonus qayta hisoblanadi; "berilmasin" — bonus yo'q.
      const upd = await as(AGENT1, 'PATCH', `/orders/${o.id}`, {
        items: [{ productId: pid(0), qtyPacks: 30 }],
        deliveryDate: o.deliveryDate,
        deliverySlot: o.deliverySlot,
        paymentMethod: 'CASH',
        version: o.version,
        applyBonus: true,
      });
      expect(upd.statusCode, upd.body).toBe(200);
      const u = orderDetailSchema.parse(upd.json());
      expect(u.items.filter((i) => i.isBonus).map((i) => i.qtyPacks)).toEqual([3]);
      const off = await as(AGENT1, 'PATCH', `/orders/${o.id}`, {
        items: [{ productId: pid(0), qtyPacks: 30 }],
        deliveryDate: o.deliveryDate,
        deliverySlot: o.deliverySlot,
        paymentMethod: 'CASH',
        version: u.version,
        applyBonus: false,
      });
      expect(orderDetailSchema.parse(off.json()).items.some((i) => i.isBonus)).toBe(false);
    });

    it('B96: daftardan kiritishda ham bonus; summa o‘zgarmaydi, so‘ralmasa — yo‘q', async () => {
      await as(ADMIN, 'PUT', '/admin/settings/bonus', rule);
      const body = {
        shopId,
        soldOn: '2026-12-01',
        items: [{ productId: pid(0), qtyPacks: 21 }],
        paymentMethod: 'CASH',
      };
      const res = await as(AGENT1, 'POST', '/orders/ledger', {
        ...body,
        clientId: ulid(),
        applyBonus: true,
      });
      expect(res.statusCode, res.body).toBe(201);
      const o = orderDetailSchema.parse(res.json());
      expect(o.source).toBe('LEDGER');
      expect(
        o.items.filter((i) => i.isBonus).map((i) => [i.productId, i.qtyPacks, i.lineTotal]),
      ).toEqual([[pid(0), 2, 0]]);
      expect(o.total).toBe(price(0) * 21);
      const none = await as(AGENT1, 'POST', '/orders/ledger', { ...body, clientId: ulid() });
      expect(orderDetailSchema.parse(none.json()).items.some((i) => i.isBonus)).toBe(false);
    });

    it('B81: "barcha mahsulot birga" — jami bloklar; eng ko‘p olingan yoki tanlangan mahsulot', async () => {
      const order = { product: off, order: on };
      expect((await as(ADMIN, 'PUT', '/admin/settings/bonus', order)).statusCode).toBe(200);
      // 6 + 4 = 10 blok → +1 blok, eng ko'p olingan (pid 0) dan.
      const a = await create({
        items: [
          { productId: pid(0), qtyPacks: 6 },
          { productId: pid(1), qtyPacks: 4 },
        ],
        applyBonus: true,
      });
      const ba = a.items.filter((i) => i.isBonus);
      expect(ba.map((i) => [i.productId, i.qtyPacks])).toEqual([[pid(0), 1]]);
      // 13 + 9 = 22 → +2, agent tanlagan mahsulot (pid 1).
      const b = await create({
        items: [
          { productId: pid(0), qtyPacks: 13 },
          { productId: pid(1), qtyPacks: 9 },
        ],
        applyBonus: true,
        bonusProductId: pid(1),
      });
      expect(b.items.filter((i) => i.isBonus).map((i) => [i.productId, i.qtyPacks])).toEqual([
        [pid(1), 2],
      ]);
      // 5 + 4 = 9 — bonus yo'q.
      const c = await create({
        items: [
          { productId: pid(0), qtyPacks: 5 },
          { productId: pid(1), qtyPacks: 4 },
        ],
        applyBonus: true,
      });
      expect(c.items.some((i) => i.isBonus)).toBe(false);
      await as(ADMIN, 'PUT', '/admin/settings/bonus', rule);
    });

    it('B84: ikkala qoida birga — qo‘shilmaydi, kattasi beriladi', async () => {
      await as(ADMIN, 'PUT', '/admin/settings/bonus', { product: on, order: on });
      // pid0: 12 → +1 (o'zidan); jami 12 + 8 = 20 → +2 (eng ko'p olingan pid0) ⇒ kattasi: pid0 +2.
      const a = await create({
        items: [
          { productId: pid(0), qtyPacks: 12 },
          { productId: pid(1), qtyPacks: 8 },
        ],
        applyBonus: true,
      });
      expect(a.items.filter((i) => i.isBonus).map((i) => [i.productId, i.qtyPacks])).toEqual([
        [pid(0), 2],
      ]);
      await as(ADMIN, 'PUT', '/admin/settings/bonus', rule);
    });

    it('B89: tanlangan mahsulotdan butun bonus; alohida bonus nakladnoy va bonuslar reestri', async () => {
      await as(ADMIN, 'PUT', '/admin/settings/bonus', rule);
      // 25 + 12 → har biridan 2 + 1 = 3 blok; agent pid1 ni tanladi → hammasi pid1 dan.
      const o = await create({
        items: [
          { productId: pid(0), qtyPacks: 25 },
          { productId: pid(1), qtyPacks: 12 },
        ],
        applyBonus: true,
        bonusProductId: pid(1),
      });
      expect(o.items.filter((i) => i.isBonus).map((i) => [i.productId, i.qtyPacks])).toEqual([
        [pid(1), 3],
      ]);
      const inv = await as(ADMIN, 'GET', `/orders/${o.id}/invoice.pdf`);
      expect(inv.statusCode).toBe(200);
      const binv = await as(ADMIN, 'GET', `/orders/${o.id}/bonus-invoice.pdf`);
      expect(binv.statusCode, binv.body).toBe(200);
      expect(binv.headers['content-type']).toContain('application/pdf');
      expect((await as(AGENT1, 'GET', `/orders/${o.id}/bonus-invoice.pdf`)).statusCode).toBe(200);
      // Bonussiz buyurtmada bonus nakladnoy yo'q.
      const plain = await create({ items: [{ productId: pid(0), qtyPacks: 9 }] });
      expect((await as(ADMIN, 'GET', `/orders/${plain.id}/bonus-invoice.pdf`)).statusCode).toBe(
        404,
      );

      const day = (d: number) =>
        new Date(Date.now() + 5 * 3_600_000 + d * 86_400_000).toISOString().slice(0, 10);
      const q = `/bonuses?from=${day(-1)}&to=${day(1)}`;
      // B91: agent — faqat o'z bonuslari; boshqa agent bu buyurtmani ko'rmaydi.
      const mine = bonusReportSchema.parse((await as(AGENT1, 'GET', q)).json());
      expect(mine.orders.find((x) => x.orderId === o.id)?.value).toBe(price(1) * 3);
      const other = await as(phone('agent2'), 'GET', q);
      expect(other.statusCode).toBe(200);
      expect(bonusReportSchema.parse(other.json()).orders.some((x) => x.orderId === o.id)).toBe(
        false,
      );
      const res = await as(ADMIN, 'GET', q);
      expect(res.statusCode, res.body).toBe(200);
      const r = bonusReportSchema.parse(res.json());
      const row = r.orders.find((x) => x.orderId === o.id);
      expect(row?.packs).toBe(3);
      expect(row?.lines.map((l) => l.productId)).toEqual([pid(1)]);
      expect(row?.lines[0]?.unitPrice).toBe(price(1));
      expect(row?.value).toBe(price(1) * 3);
      expect(r.totals.value).toBe(r.orders.reduce((a, x) => a + x.value, 0));
      expect(r.orders.some((x) => x.orderId === plain.id)).toBe(false);
      expect(r.totals.packs).toBe(r.orders.reduce((a, x) => a + x.packs, 0));
      expect(r.products.find((p) => p.productId === pid(1))?.packs).toBeGreaterThanOrEqual(3);
      // Agent bosh ekrani: "Bonuslar" kartasi.
      const home = agentHomeSchema.parse((await as(AGENT1, 'GET', '/agent/home')).json());
      expect(home.bonus.today).toBeGreaterThanOrEqual(3);
      expect(home.bonus.month).toBeGreaterThanOrEqual(home.bonus.today);
      expect(home.bonus.monthOrders).toBeGreaterThanOrEqual(1);
      expect(home.bonus.todayValue).toBeGreaterThanOrEqual(price(1) * 3);
      expect(home.bonus.monthValue).toBeGreaterThanOrEqual(home.bonus.todayValue);
      for (const format of ['pdf', 'xlsx']) {
        expect((await as(ADMIN, 'GET', `${q}&format=${format}`)).statusCode).toBe(200);
      }
    });

    it('agent "bermayman" desa yoki admin taqiqlasa — bonus yo‘q', async () => {
      await as(ADMIN, 'PUT', '/admin/settings/bonus', rule);
      const a = await create({ items: [{ productId: pid(0), qtyPacks: 20 }] });
      expect(a.items.some((i) => i.isBonus)).toBe(false);
      await as(ADMIN, 'PUT', '/admin/settings/bonus', { product: off, order: off });
      const b = await create({ items: [{ productId: pid(0), qtyPacks: 20 }], applyBonus: true });
      expect(b.items.some((i) => i.isBonus)).toBe(false);
    });
  });

  describe('B90: ish vaqti', () => {
    it('admin ish kunlarini, qabul soatini, oraliqlarni o‘zgartiradi; agent config da ko‘rinadi', async () => {
      const before = (await as(ADMIN, 'GET', '/admin/settings/schedule')).json<unknown>();
      const next = {
        workingDays: [7, 1, 2, 3, 4, 5, 6],
        orderCutoffTime: '18:30',
        deliverySlots: ['14:00-18:00', '09:00-13:00'],
      };
      expect((await as(AGENT1, 'PUT', '/admin/settings/schedule', next)).statusCode).toBe(403);
      const bad = await as(ADMIN, 'PUT', '/admin/settings/schedule', { ...next, workingDays: [] });
      expect(bad.statusCode).toBe(400);
      const badSlot = await as(ADMIN, 'PUT', '/admin/settings/schedule', {
        ...next,
        deliverySlots: ['18:00-09:00'],
      });
      expect(badSlot.statusCode).toBe(400);
      const res = await as(ADMIN, 'PUT', '/admin/settings/schedule', next);
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toEqual({
        workingDays: [1, 2, 3, 4, 5, 6, 7],
        orderCutoffTime: '18:30',
        deliverySlots: ['09:00-13:00', '14:00-18:00'],
      });
      const c = agentConfigSchema.parse((await as(AGENT1, 'GET', '/agent/config')).json());
      expect(c.workingDays).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(c.orderCutoffTime).toBe('18:30');
      expect(c.deliverySlots).toEqual(['09:00-13:00', '14:00-18:00']);
      expect((await as(ADMIN, 'PUT', '/admin/settings/schedule', before)).statusCode).toBe(200);
    });
  });

  describe('B76: chegirma (mahsulot foizi + blok pog‘onasi)', () => {
    it('admin saqlaydi; agent saqlay olmaydi; config da ko‘rinadi', async () => {
      const rule = { enabled: true, products: [{ productId: pid(0), pct: 10 }], tiers: [] };
      expect((await as(AGENT1, 'PUT', '/admin/settings/discount', rule)).statusCode).toBe(403);
      const res = await as(ADMIN, 'PUT', '/admin/settings/discount', rule);
      expect(res.statusCode, res.body).toBe(200);
      const c = agentConfigSchema.parse((await as(AGENT1, 'GET', '/agent/config')).json());
      expect(c.discount).toEqual(rule);
    });

    it('buyurtmada: subtotal − chegirma = total; o‘chirilsa chegirma yo‘q', async () => {
      const rule = {
        enabled: true,
        products: [{ productId: pid(0), pct: 10 }],
        tiers: [{ minPacks: 20, pct: 5 }],
      };
      await as(ADMIN, 'PUT', '/admin/settings/discount', rule);
      const o = await create({
        items: [
          { productId: pid(0), qtyPacks: 10 },
          { productId: pid(1), qtyPacks: 10 },
        ],
      });
      const sub = price(0) * 10 + price(1) * 10;
      const productOff = Math.round((price(0) * 10 * 10) / 100);
      const tierOff = Math.round(((sub - productOff) * 5) / 100);
      expect(o.subtotal).toBe(sub);
      expect(o.discount).toBe(productOff + tierOff);
      expect(o.total).toBe(sub - productOff - tierOff);

      await as(ADMIN, 'PUT', '/admin/settings/discount', { ...rule, enabled: false });
      const b = await create({ items: [{ productId: pid(0), qtyPacks: 30 }] });
      expect(b.discount).toBe(0);
      expect(b.total).toBe(price(0) * 30);
    });
  });

  describe('B77: nakladnoy raqami, qidirish, reestr', () => {
    it('har buyurtma ketma-ket o‘zgarmas raqam oladi; tahrirda o‘zgarmaydi', async () => {
      const a = await create();
      const b = await create();
      expect(a.invoiceNo).toBeGreaterThan(0);
      expect(b.invoiceNo).toBe((a.invoiceNo ?? 0) + 1);
      const upd = await as(AGENT1, 'PATCH', `/orders/${a.id}`, {
        items: [{ productId: pid(0), qtyPacks: Math.ceil(700_000 / price(0)) }],
        deliveryDate: a.deliveryDate,
        deliverySlot: a.deliverySlot,
        paymentMethod: 'CASH',
        version: a.version,
      });
      expect(upd.statusCode, upd.body).toBe(200);
      expect(orderDetailSchema.parse(upd.json()).invoiceNo).toBe(a.invoiceNo);
    });

    it('qidirish: raqam bo‘yicha aniq topiladi; agent faqat o‘zinikini ko‘radi', async () => {
      const a = await create();
      const no = String(a.invoiceNo);
      const res = await as(ADMIN, 'GET', `/invoices?q=${no}`);
      expect(res.statusCode, res.body).toBe(200);
      const list = invoiceListSchema.parse(res.json());
      expect(list.items[0]?.orderId).toBe(a.id);
      expect(list.items[0]?.invoiceNo).toBe(a.invoiceNo);
      const mine = invoiceListSchema.parse((await as(AGENT1, 'GET', `/invoices?q=${no}`)).json());
      expect(mine.items[0]?.orderId).toBe(a.id);
      const other = invoiceListSchema.parse((await as(AGENT2, 'GET', `/invoices?q=${no}`)).json());
      expect(other.items.some((x) => x.orderId === a.id)).toBe(false);
      const byShop = invoiceListSchema.parse(
        (await as(ADMIN, 'GET', `/invoices?q=${encodeURIComponent('Mehrob')}`)).json(),
      );
      expect(byShop.items.length).toBeGreaterThan(0);
    });

    it('reestr: bugungi nakladnoylar, mahsulot jami; Excel/PDF; agentga yopiq', async () => {
      const a = await create();
      const day = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
      const res = await as(ADMIN, 'GET', `/invoices/register?from=${day}&to=${day}`);
      expect(res.statusCode, res.body).toBe(200);
      const r = invoiceRegisterSchema.parse(res.json());
      expect(r.invoices.some((x) => x.orderId === a.id)).toBe(true);
      expect(r.totals.invoices).toBe(r.invoices.length);
      expect(r.totals.sum).toBe(r.invoices.reduce((x, y) => x + y.total, 0));
      expect(r.products.reduce((x, p) => x + p.packs, 0)).toBe(r.totals.packs);
      const xlsx = await as(ADMIN, 'GET', `/invoices/register?from=${day}&to=${day}&format=xlsx`);
      expect(xlsx.statusCode).toBe(200);
      expect(xlsx.rawPayload.subarray(0, 2).toString()).toBe('PK');
      const pdf = await as(ADMIN, 'GET', `/invoices/register?from=${day}&to=${day}&format=pdf`);
      expect(pdf.statusCode).toBe(200);
      expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
      expect((await as(AGENT1, 'GET', `/invoices/register?from=${day}&to=${day}`)).statusCode).toBe(
        403,
      );
    });
  });
  describe('B80: analitika', () => {
    it('agent — o‘z savdosi, admin — hammasi; top mahsulot va magazin', async () => {
      const a = await create();
      const res = await as(AGENT1, 'GET', '/analytics?period=week');
      expect(res.statusCode, res.body).toBe(200);
      const mine = analyticsSchema.parse(res.json());
      expect(mine.sales.orders).toBeGreaterThan(0);
      expect(mine.days).toHaveLength(7);
      expect(mine.days.reduce((x, d) => x + d.amount, 0)).toBe(mine.sales.amount);
      expect(mine.products[0]?.imageUrl).toContain('/');
      expect(mine.products.reduce((x, p) => x + p.packs, 0)).toBeLessThanOrEqual(mine.sales.packs);
      expect(mine.shops.length).toBeGreaterThan(0);
      expect(mine.agents).toEqual([]);
      const other = analyticsSchema.parse((await as(AGENT2, 'GET', '/analytics')).json());
      const all = analyticsSchema.parse((await as(ADMIN, 'GET', '/analytics?period=week')).json());
      expect(all.sales.amount).toBeGreaterThanOrEqual(mine.sales.amount + other.sales.amount);
      expect(all.agents.length).toBeGreaterThan(0);
      expect(all.sales.amount).toBeGreaterThanOrEqual(a.total);
      expect((await as(AGENT1, 'GET', '/analytics?period=year')).statusCode).toBe(400);
    });
  });
});
