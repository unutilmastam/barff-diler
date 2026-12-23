import {
  agentConfigSchema,
  apiErrorSchema,
  authTokenResponseSchema,
  catalogListSchema,
  courierCashSchema,
  courierFileSchema,
  courierHistorySchema,
  courierTaskDetailSchema,
  courierTasksSchema,
  docManifestSchema,
  firstDeliveryDay,
  orderDetailSchema,
  receiptSchema,
  shopListSchema,
  staffDebtSchema,
  type AgentConfig,
  type CatalogProduct,
  type OrderCreate,
  type OrderDetail,
  failedOrderListSchema,
  tashkentDate,
  toIsoDay,
  warehouseQueueSchema,
} from '@barff/shared';
import { agentCashSchema } from '@barff/shared/agent-cash';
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

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const AGENT1 = phone('agent1');
const ADMIN = phone('admin');
const WAREHOUSE = phone('warehouse');
const COURIER1 = phone('courier1');
const COURIER2 = phone('courier2');

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 2),
]);

describe.skipIf(!url)('Kuryer (B14, MySQL)', () => {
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
    extra: Partial<OrderCreate> = {},
  ): Promise<OrderDetail> => {
    const res = await as(AGENT1, 'POST', '/orders', {
      clientId: ulid(),
      shopId,
      items: lines.map((l) => ({ productId: pid(l.i), qtyPacks: l.qty })),
      deliveryDate: delivery,
      deliverySlot: cfg.deliverySlots[0] ?? '09:00-12:00',
      paymentMethod,
      ...extra,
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

  const stockOf = async (productPublicId: string) => {
    const [row] = await database.db
      .select({ onHand: s.stock.onHand, reserved: s.stock.reserved })
      .from(s.stock)
      .innerJoin(s.products, eq(s.products.id, s.stock.productId))
      .where(eq(s.products.publicId, productPublicId));
    return row ?? { onHand: 0, reserved: 0 };
  };

  const setSetting = async (key: string, value: unknown) => {
    await database.db
      .insert(s.settings)
      .values({ key, value })
      .onDuplicateKeyUpdate({ set: { value } });
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({
        NODE_ENV: 'test',
        UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-b14-')),
        RATE_LIMIT_MAX: '100000',
      }),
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
    // Qoldiq donada: 200 blok.
    await database.db
      .update(s.stock)
      .set({ onHand: 200 * (products[0]?.packSize ?? 1), reserved: 0 });
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  it('topshiriqlar: faqat o‘ziniki; RBAC; tafsilot', async () => {
    const o = await assigned([{ i: 0, qty: enough(0) }]);
    const res = await as(COURIER1, 'GET', '/courier/orders');
    expect(res.statusCode, res.body).toBe(200);
    const list = courierTasksSchema.parse(res.json());
    const t = list.items.find((x) => x.id === o.id);
    expect(t?.status).toBe('ASSIGNED');
    expect(t?.cashToCollect).toBe(o.total);
    expect(t?.totalPacks).toBe(enough(0));
    expect(t?.weightKg).toBeGreaterThan(0);
    expect(t?.lat).toBeGreaterThan(30);
    expect(list.config.signatureMode).toBe('optional');

    const other = courierTasksSchema.parse((await as(COURIER2, 'GET', '/courier/orders')).json());
    expect(other.items.some((x) => x.id === o.id)).toBe(false);
    expect((await as(COURIER2, 'GET', `/courier/orders/${o.id}`)).statusCode).toBe(404);
    expect((await as(AGENT1, 'GET', '/courier/orders')).statusCode).toBe(403);
    expect((await as(ADMIN, 'GET', '/courier/cash')).statusCode).toBe(403);

    const d = courierTaskDetailSchema.parse(
      (await as(COURIER1, 'GET', `/courier/orders/${o.id}`)).json(),
    );
    expect(d.items).toHaveLength(1);
    expect(d.allowedTransitions).toEqual(expect.arrayContaining(['ACCEPTED']));

    // Boshqa kuryer o'tkaza olmaydi
    expect((await move(COURIER2, o.id, { to: 'ACCEPTED' }, o.version)).statusCode).toBe(404);
  });

  it('B31: «Rad etish» — ASSIGNED → READY, kuryer ro‘yxatidan chiqadi, qayta biriktiriladi', async () => {
    const o = await assigned([{ i: 1, qty: enough(1) }]);
    const r = await move(COURIER1, o.id, { to: 'READY', note: 'Mashina buzildi' }, o.version);
    expect(r.statusCode, r.body).toBe(200);
    const d = orderDetailSchema.parse(r.json());
    expect(d.status).toBe('READY');
    const [row] = await database.db
      .select({ courierId: s.orders.courierId })
      .from(s.orders)
      .where(eq(s.orders.publicId, o.id));
    expect(row?.courierId).toBeNull();
    const list = courierTasksSchema.parse((await as(COURIER1, 'GET', '/courier/orders')).json());
    expect(list.items.some((x) => x.id === o.id)).toBe(false);
    // Yo'ldagi buyurtmani rad etib bo'lmaydi (faqat ASSIGNED dan)
    const o2 = await assigned([{ i: 1, qty: enough(1) }]);
    const acc = await move(COURIER1, o2.id, { to: 'ACCEPTED' }, o2.version);
    expect(acc.statusCode, acc.body).toBe(200);
    const no = await move(COURIER1, o2.id, { to: 'READY' }, await versionOf(o2.id));
    expect(no.statusCode).not.toBe(200);
  });

  it('qabul → yo‘lda → topshirdi: naqd, rasm (JPEG), imzo, qarz jurnali, reys, holat', async () => {
    await setSetting('receipt_enabled_courier', true);
    const o = await assigned([{ i: 1, qty: enough(1) }]);
    const before = await stockOf(pid(1));
    const [shopBefore] = await database.db
      .select({ balance: s.shops.balance })
      .from(s.shops)
      .where(eq(s.shops.publicId, shopId));

    const acc = await move(
      COURIER1,
      o.id,
      { to: 'ACCEPTED', geo: { lat: 41.3, lng: 69.25 } },
      o.version,
    );
    expect(acc.statusCode, acc.body).toBe(200);
    const [me] = await database.db
      .select({ st: s.users.courierStatus })
      .from(s.users)
      .where(eq(s.users.phone, COURIER1));
    expect(me?.st).toBe('BUSY');
    const off = await as(COURIER1, 'PATCH', '/courier/status', { status: 'OFF' });
    expect(off.statusCode).toBe(409);

    const way = await move(COURIER1, o.id, { to: 'ON_THE_WAY' }, await versionOf(o.id));
    expect(way.statusCode, way.body).toBe(200);

    const loc = await as(COURIER1, 'POST', '/courier/location', {
      lat: 41.31,
      lng: 69.26,
      accuracyM: 12,
    });
    expect(loc.statusCode, loc.body).toBe(200);
    expect(loc.json()).toEqual({ saved: true });
    const again = await as(COURIER1, 'POST', '/courier/location', { lat: 41.32, lng: 69.27 });
    expect(again.json()).toEqual({ saved: false, reason: 'TOO_SOON' });

    const photo = await as(COURIER1, 'POST', '/courier/proof-photos', JPEG, {
      'content-type': 'image/jpeg',
    });
    expect(photo.statusCode, photo.body).toBe(201);
    const proof = courierFileSchema.parse(photo.json());
    expect(proof.key).toMatch(/^proofs\/.+\.jpg$/);
    const sig = await as(COURIER1, 'POST', '/courier/signatures', PNG, {
      'content-type': 'image/png',
    });
    expect(sig.statusCode, sig.body).toBe(201);
    const signature = courierFileSchema.parse(sig.json());
    const served = await as(ADMIN, 'GET', `/files/${proof.key}`);
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toBe('image/jpeg');

    // Summa farq qilsa — izoh majburiy
    const v = await versionOf(o.id);
    const noNote = await move(
      COURIER1,
      o.id,
      { to: 'DELIVERED', cashCollected: o.total - 1000 },
      v,
    );
    expect(noNote.statusCode).toBe(400);
    expect(apiErrorSchema.parse(noNote.json()).error.message).toMatch(/izoh/);
    const noCash = await move(COURIER1, o.id, { to: 'DELIVERED' }, v);
    expect(noCash.statusCode).toBe(400);
    const badKey = await move(
      COURIER1,
      o.id,
      { to: 'DELIVERED', cashCollected: o.total, proofPhotoKey: 'proofs/nope.jpg' },
      v,
    );
    expect(badKey.statusCode).toBe(400);

    const done = await move(
      COURIER1,
      o.id,
      {
        to: 'DELIVERED',
        cashCollected: o.total - 1000,
        note: 'Mayda yo‘q edi',
        proofPhotoKey: proof.key,
        signatureKey: signature.key,
        receivedBy: 'MOCK Sotuvchi',
        geo: { lat: 41.311, lng: 69.279, accuracyM: 8 },
      },
      v,
    );
    expect(done.statusCode, done.body).toBe(200);
    const d = orderDetailSchema.parse(done.json());
    expect(d.status).toBe('DELIVERED');
    expect(d.paymentStatus).toBe('PARTIAL');
    const ev = d.events.at(-1);
    expect(ev?.meta?.receivedBy).toBe('MOCK Sotuvchi');
    expect(ev?.meta?.cashCollected).toBe(o.total - 1000);
    // Masofa faqat boshqaruvga ko'rinadi
    expect(ev?.meta?.distanceM).toBeUndefined();
    const adminView = orderDetailSchema.parse((await as(ADMIN, 'GET', `/orders/${o.id}`)).json());
    expect(typeof adminView.events.at(-1)?.meta?.distanceM).toBe('number');
    // B39: yuk rasmi va imzo — admin va agent buyurtma tafsilotida.
    expect(adminView.deliveryProof).toMatchObject({
      photoUrl: `/api/v1/files/${proof.key}`,
      signatureUrl: `/api/v1/files/${signature.key}`,
      receivedBy: 'MOCK Sotuvchi',
    });
    const agentView = orderDetailSchema.parse((await as(AGENT1, 'GET', `/orders/${o.id}`)).json());
    expect(agentView.deliveryProof?.photoUrl).toBe(adminView.deliveryProof?.photoUrl);
    expect((await as(AGENT1, 'GET', `/files/${proof.key}`)).statusCode).toBe(200);
    expect((await as(AGENT1, 'GET', `/files/${signature.key}`)).statusCode).toBe(200);

    const after = await stockOf(pid(1));
    expect(after.onHand).toBe(before.onHand - enough(1) * (products[1]?.packSize ?? 1));
    expect(after.reserved).toBe(before.reserved - enough(1) * (products[1]?.packSize ?? 1));

    const [shopAfter] = await database.db
      .select({ balance: s.shops.balance })
      .from(s.shops)
      .where(eq(s.shops.publicId, shopId));
    expect(shopAfter?.balance).toBe((shopBefore?.balance ?? 0) - 1000);
    const [row] = await database.db
      .select({ id: s.orders.id, tripId: s.orders.tripId })
      .from(s.orders)
      .where(eq(s.orders.publicId, o.id));
    const ledger = await database.db
      .select()
      .from(s.ledgerEntries)
      .where(eq(s.ledgerEntries.orderId, row?.id ?? 0));
    expect(ledger.map((l) => [l.type, l.amount]).sort()).toEqual(
      [
        ['ORDER_DEBIT', -o.total],
        ['PAYMENT_CASH', o.total - 1000],
      ].sort(),
    );
    const files = await database.db
      .select({ kind: s.orderFiles.kind })
      .from(s.orderFiles)
      .where(eq(s.orderFiles.orderId, row?.id ?? 0));
    expect(files.map((f) => f.kind).sort()).toEqual(['PROOF_PHOTO', 'SIGNATURE']);
    const [events] = await database.db
      .select({ lat: s.orderEvents.lat })
      .from(s.orderEvents)
      .where(and(eq(s.orderEvents.orderId, row?.id ?? 0), eq(s.orderEvents.toStatus, 'DELIVERED')));
    expect(events?.lat).toBeCloseTo(41.311, 5);

    // Kassa
    const cash = courierCashSchema.parse((await as(COURIER1, 'GET', '/courier/cash')).json());
    expect(cash.orders.find((x) => x.id === o.id)?.amount).toBe(o.total - 1000);
    expect(cash.onHand).toBeGreaterThanOrEqual(o.total - 1000);

    // B44: kuryer o'ziga biriktirilgan buyurtma nakladnoyini oladi.
    const inv = await as(COURIER1, 'GET', `/orders/${o.id}/invoice.pdf`);
    expect(inv.statusCode, inv.body).toBe(200);
    expect(inv.rawPayload.subarray(0, 4).toString()).toBe('%PDF');

    // Yetkazish cheki
    const rc = await as(COURIER1, 'POST', `/orders/${o.id}/receipts`, { kind: 'DELIVERY' });
    expect(rc.statusCode, rc.body).toBe(201);
    const receipt = receiptSchema.parse(rc.json());
    expect(receipt.snapshot.cashCollected).toBe(o.total - 1000);
    expect(receipt.snapshot.receivedBy).toBe('MOCK Sotuvchi');
    expect(receipt.snapshot.debtAfter).toBeGreaterThanOrEqual(1000);
    expect(
      (await as(COURIER1, 'POST', `/orders/${o.id}/receipts`, { kind: 'ORDER' })).statusCode,
    ).toBe(403);

    // B63: hujjatlar manifesti — rasm, imzo, nakladnoy, chek; boshqa kuryerga ko'rinmaydi.
    const man = async (p: string, q = '') => {
      const res = await as(p, 'GET', `/documents/manifest${q}`);
      expect(res.statusCode, res.body).toBe(200);
      return docManifestSchema.parse(res.json());
    };
    const mine = (await man(COURIER1)).items.find((x) => x.orderId === o.id);
    expect(mine?.files.map((f) => f.kind).sort()).toEqual(['PROOF_PHOTO', 'SIGNATURE']);
    expect(mine?.files.find((f) => f.kind === 'PROOF_PHOTO')?.url).toBe(
      `/api/v1/files/${proof.key}`,
    );
    expect(mine?.invoicePath).toBe(`/orders/${o.id}/invoice.pdf`);
    expect(mine?.receipts.map((x) => x.id)).toContain(receipt.id);
    expect((await man(AGENT1)).items.some((x) => x.orderId === o.id)).toBe(true);
    expect((await man(COURIER2)).items.some((x) => x.orderId === o.id)).toBe(false);
    expect((await man(phone('agent2'))).items.some((x) => x.orderId === o.id)).toBe(false);
    // Kursor: shu buyurtmadan keyingilar — o'zi qaytmaydi; limit=1 — keyingi sahifa bor.
    const q = `?since=${encodeURIComponent(mine?.updatedAt ?? '')}&after=${o.id}`;
    expect((await man(COURIER1, q)).items.some((x) => x.orderId === o.id)).toBe(false);
    const page = await man(ADMIN, '?limit=1');
    expect(page.items).toHaveLength(1);
    expect(page.next).not.toBeNull();
    const page2 = await man(
      ADMIN,
      `?limit=1&since=${encodeURIComponent(page.next?.since ?? '')}&after=${page.next?.after ?? ''}`,
    );
    expect(page2.items[0]?.orderId).not.toBe(page.items[0]?.orderId);
    expect((await as(COURIER1, 'GET', '/documents/manifest?since=bad')).statusCode).toBe(400);

    // Tarix
    const hist = courierHistorySchema.parse((await as(COURIER1, 'GET', '/courier/history')).json());
    expect(hist.items.find((x) => x.id === o.id)?.status).toBe('DELIVERED');

    // B29: haftalik statistika — bugun (oxirgi kun) shu yetkazish hisoblangan.
    const tasksNow = courierTasksSchema.parse(
      (await as(COURIER1, 'GET', '/courier/orders')).json(),
    );
    expect(tasksNow.week).toHaveLength(7);
    expect(tasksNow.week.at(-1)?.delivered).toBeGreaterThanOrEqual(1);
    expect(tasksNow.week.at(-1)?.cash).toBeGreaterThanOrEqual(o.total - 1000);

    // Admin naqdni qabul qiladi
    const [trip] = await database.db
      .select({ publicId: s.deliveryTrips.publicId, status: s.deliveryTrips.status })
      .from(s.deliveryTrips)
      .where(eq(s.deliveryTrips.id, row?.tripId ?? 0));
    expect(trip).toBeDefined();
    expect(
      (await as(COURIER1, 'POST', `/admin/trips/${trip?.publicId ?? ''}/handover`)).statusCode,
    ).toBe(403);
    // B64: 5 000 kam berdi — farq kuryerning xodim qarziga izoh bilan yoziladi.
    const tripCash = o.total - 1000;
    const ho = await as(ADMIN, 'POST', `/admin/trips/${trip?.publicId ?? ''}/handover`, {
      counted: tripCash - 5000,
      note: 'MOCK kam berdi',
    });
    expect(ho.statusCode, ho.body).toBe(200);
    const debts = staffDebtSchema
      .array()
      .parse((await as(ADMIN, 'GET', '/admin/staff-debts')).json());
    const cd = debts.find((d) => d.role === 'COURIER' && d.name === 'MOCK Kuryer 1');
    expect(cd?.outstanding).toBe(5000);
    expect(cd?.items[0]?.note).toContain('MOCK kam berdi');
    expect(
      (await as(ADMIN, 'POST', `/admin/trips/${trip?.publicId ?? ''}/handover`)).statusCode,
    ).toBe(409);
    const cash2 = courierCashSchema.parse((await as(COURIER1, 'GET', '/courier/cash')).json());
    expect(cash2.orders.find((x) => x.id === o.id)?.handedOver).toBe(true);
  });

  it('kam topshirildi: qolgani omborga qaytadi, summa qayta hisoblanadi', async () => {
    const o = await assigned([
      { i: 0, qty: enough(0) },
      { i: 2, qty: 4 },
    ]);
    const s0 = await stockOf(pid(0));
    const s2 = await stockOf(pid(2));
    await move(COURIER1, o.id, { to: 'ACCEPTED' }, o.version);
    await move(COURIER1, o.id, { to: 'ON_THE_WAY' }, await versionOf(o.id));
    const v = await versionOf(o.id);
    const tooMany = await move(
      COURIER1,
      o.id,
      { to: 'DELIVERED', cashCollected: 0, delivered: [{ productId: pid(2), qty: 99 }] },
      v,
    );
    expect(tooMany.statusCode).toBe(400);
    const price2 = o.items.find((x) => x.productId === pid(2))?.unitPrice ?? 0;
    const expected = o.total - price2 * 4;
    const res = await move(
      COURIER1,
      o.id,
      {
        to: 'DELIVERED',
        cashCollected: expected,
        delivered: [{ productId: pid(2), qty: 0 }],
      },
      v,
    );
    expect(res.statusCode, res.body).toBe(200);
    const d = orderDetailSchema.parse(res.json());
    expect(d.total).toBe(expected);
    expect(d.items).toHaveLength(1);
    expect(d.paymentStatus).toBe('PAID');
    const a0 = await stockOf(pid(0));
    const a2 = await stockOf(pid(2));
    expect(a0.onHand).toBe(s0.onHand - enough(0) * (products[0]?.packSize ?? 1));
    // Qaytgan bloklar omborda: onHand o'zgarmaydi, band bo'shaydi.
    expect(a2.onHand).toBe(s2.onHand);
    expect(a2.reserved).toBe(s2.reserved - 4 * (products[2]?.packSize ?? 1));
  });

  it('yetkazilmadi: sabab majburiy, yuk band qoladi; OTHER — izoh', async () => {
    const o = await assigned([{ i: 0, qty: enough(0) }]);
    await move(COURIER1, o.id, { to: 'ACCEPTED' }, o.version);
    await move(COURIER1, o.id, { to: 'ON_THE_WAY' }, await versionOf(o.id));
    const v = await versionOf(o.id);
    const reserved = (await stockOf(pid(0))).reserved;
    expect((await move(COURIER1, o.id, { to: 'FAILED' }, v)).statusCode).toBe(400);
    expect((await move(COURIER1, o.id, { to: 'FAILED', failReason: 'OTHER' }, v)).statusCode).toBe(
      400,
    );
    const res = await move(COURIER1, o.id, { to: 'FAILED', failReason: 'CLOSED' }, v);
    expect(res.statusCode, res.body).toBe(200);
    expect((await stockOf(pid(0))).reserved).toBe(reserved);
    const d = courierTaskDetailSchema.parse(
      (await as(COURIER1, 'GET', `/courier/orders/${o.id}`)).json(),
    );
    expect(d.failReason).toBe('CLOSED');
    const hist = courierHistorySchema.parse((await as(COURIER1, 'GET', '/courier/history')).json());
    expect(hist.items.find((x) => x.id === o.id)?.failReason).toBe('CLOSED');
  });

  it('B100/B101: sabab kartada va ro‘yxatda; agent qayta yuboradi, keyin ombor «Tayyor»; faqat admin bekor qiladi — qoldiq va to‘lov qaytadi', async () => {
    const failIt = async (id: string, note?: string) => {
      await move(COURIER1, id, { to: 'ACCEPTED' }, await versionOf(id));
      await move(COURIER1, id, { to: 'ON_THE_WAY' }, await versionOf(id));
      const r = await move(
        COURIER1,
        id,
        { to: 'FAILED', failReason: 'CLOSED', ...(note ? { note } : {}) },
        await versionOf(id),
      );
      expect(r.statusCode, r.body).toBe(200);
    };
    const prepaid = 50_000;
    const o = await assigned([{ i: 0, qty: enough(0) }], 'CREDIT', {
      prepaid: { method: 'CASH', amount: prepaid },
    });
    await failIt(o.id, 'Eshik yopiq, egasi telefonni olmadi');

    // Sabab: buyurtma kartasida (admin va agent) va "Yetkazilmaganlar" ro'yxatida.
    for (const who of [ADMIN, AGENT1]) {
      const d = orderDetailSchema.parse((await as(who, 'GET', `/orders/${o.id}`)).json());
      expect(d.failure).toMatchObject({
        reason: 'CLOSED',
        note: 'Eshik yopiq, egasi telefonni olmadi',
      });
      expect(d.failure?.courierName).toBeTruthy();
      const list = failedOrderListSchema.parse((await as(who, 'GET', '/orders/failed')).json());
      expect(list.items.find((x) => x.id === o.id)?.failure.reason).toBe('CLOSED');
    }
    // Kuryer ro'yxatni ko'rmaydi.
    expect((await as(COURIER1, 'GET', '/orders/failed')).statusCode).toBe(403);

    // B101: agent bekor qila olmaydi va "Tayyor" ham bosa olmaydi — faqat qayta yuboradi.
    const agentView = orderDetailSchema.parse((await as(AGENT1, 'GET', `/orders/${o.id}`)).json());
    expect(agentView.allowedTransitions).toEqual([]);
    expect(agentView.failure?.canReschedule).toBe(true);
    expect(agentView.failure?.rescheduledTo).toBeNull();
    let v = await versionOf(o.id);
    expect((await move(AGENT1, o.id, { to: 'CANCELLED', note: 'x' }, v)).statusCode).toBe(409);
    expect((await move(AGENT1, o.id, { to: 'READY' }, v)).statusCode).toBe(409);
    // Ombor qayta yuborilmaguncha "Tayyor" bosa olmaydi.
    const whView = orderDetailSchema.parse((await as(WAREHOUSE, 'GET', `/orders/${o.id}`)).json());
    expect(whView.allowedTransitions).not.toContain('READY');
    expect(whView.failure?.canReschedule).toBe(false);
    const early = await move(WAREHOUSE, o.id, { to: 'READY' }, v);
    expect(early.statusCode, early.body).toBe(409);
    // Ombor va kuryer qayta yubora olmaydi; o'tgan sana — 400.
    const tomorrow = toIsoDay(tashkentDate(new Date(Date.now() + 24 * 60 * 60 * 1000)));
    expect(
      (await as(WAREHOUSE, 'POST', `/orders/${o.id}/reschedule`, { deliveryDate: tomorrow }))
        .statusCode,
    ).toBe(403);
    expect(
      (await as(AGENT1, 'POST', `/orders/${o.id}/reschedule`, { deliveryDate: '2020-01-01' }))
        .statusCode,
    ).toBe(400);
    const re = await as(AGENT1, 'POST', `/orders/${o.id}/reschedule`, {
      deliveryDate: tomorrow,
      version: v,
    });
    expect(re.statusCode, re.body).toBe(200);
    const resched = orderDetailSchema.parse(re.json());
    expect(resched.status).toBe('FAILED');
    expect(resched.deliveryDate).toBe(tomorrow);
    expect(resched.failure?.rescheduledTo).toBe(tomorrow);
    expect(resched.failure?.reason).toBe('CLOSED');
    // Ro'yxatda qoladi, "qayta yuborildi" belgisi bilan.
    const mid = failedOrderListSchema.parse((await as(ADMIN, 'GET', '/orders/failed')).json());
    expect(mid.items.find((x) => x.id === o.id)?.failure.rescheduledTo).toBe(tomorrow);
    // Ombor navbatida endi "Tayyor" bor.
    const q = warehouseQueueSchema.parse((await as(WAREHOUSE, 'GET', '/warehouse/queue')).json());
    expect(q.items.find((x) => x.id === o.id)?.allowedTransitions).toContain('READY');
    const ready = await move(WAREHOUSE, o.id, { to: 'READY' }, await versionOf(o.id));
    expect(ready.statusCode, ready.body).toBe(200);
    const back = orderDetailSchema.parse(ready.json());
    expect(back.status).toBe('READY');
    expect(back.deliveryDate).toBe(tomorrow);
    const after = failedOrderListSchema.parse((await as(ADMIN, 'GET', '/orders/failed')).json());
    expect(after.items.some((x) => x.id === o.id)).toBe(false);

    // Yana yetkazilmadi → admin bekor qiladi: band bo'shaydi, oldindan to'lov storno.
    const a = await as(WAREHOUSE, 'POST', `/orders/${o.id}/assign`, {
      courierId: courier1,
      version: await versionOf(o.id),
    });
    expect(a.statusCode, a.body).toBe(200);
    await failIt(o.id);
    const before = await stockOf(pid(0));
    const [shopBefore] = await database.db
      .select({ balance: s.shops.balance })
      .from(s.shops)
      .where(eq(s.shops.publicId, shopId));
    v = await versionOf(o.id);
    expect((await move(WAREHOUSE, o.id, { to: 'CANCELLED', note: 'x' }, v)).statusCode).toBe(409);
    const c = await move(ADMIN, o.id, { to: 'CANCELLED', note: 'Magazin yopilgan' }, v);
    expect(c.statusCode, c.body).toBe(200);
    const cancelled = orderDetailSchema.parse(c.json());
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.paidAmount).toBe(0);
    expect(cancelled.paymentStatus).toBe('UNPAID');
    expect(cancelled.events.at(-1)?.meta?.refunded).toBe(prepaid);
    const st = await stockOf(pid(0));
    expect(st.onHand).toBe(before.onHand);
    expect(st.reserved).toBe(before.reserved - enough(0) * (products[0]?.packSize ?? 1));
    const [shopAfter] = await database.db
      .select({ balance: s.shops.balance })
      .from(s.shops)
      .where(eq(s.shops.publicId, shopId));
    expect(shopAfter?.balance).toBe((shopBefore?.balance ?? 0) - prepaid);
    // Agent qo'lidagi naqd ro'yxatidan ham chiqdi (storno qilingan).
    const [orig] = await database.db
      .select({ reversedAt: s.ledgerEntries.reversedAt })
      .from(s.ledgerEntries)
      .innerJoin(s.orders, eq(s.orders.id, s.ledgerEntries.orderId))
      .where(and(eq(s.orders.publicId, o.id), eq(s.ledgerEntries.type, 'PAYMENT_CASH')));
    expect(orig?.reversedAt).not.toBeNull();
  });

  it('B102: agent «Naqd» — sotuvlardan olingan pul (avans, kuryer naqdi), bekor qilingani chiqadi', async () => {
    const cashOf = async (period: string) =>
      agentCashSchema.parse((await as(AGENT1, 'GET', `/agent/cash?period=${period}`)).json());
    const before = await cashOf('day');
    const beforeAll = await cashOf('all');
    const beforeYesterday = await cashOf('yesterday');
    // Avans (naqd) bilan buyurtma.
    const a = await assigned([{ i: 0, qty: enough(0) }], 'CREDIT', {
      prepaid: { method: 'CASH', amount: 40_000 },
    });
    // Kuryer naqd olib topshirgan buyurtma.
    const b = await assigned([{ i: 0, qty: enough(0) }], 'CASH');
    await move(COURIER1, b.id, { to: 'ACCEPTED' }, await versionOf(b.id));
    await move(COURIER1, b.id, { to: 'ON_THE_WAY' }, await versionOf(b.id));
    const done = await move(
      COURIER1,
      b.id,
      { to: 'DELIVERED', cashCollected: b.total },
      await versionOf(b.id),
    );
    expect(done.statusCode, done.body).toBe(200);
    const mid = await cashOf('day');
    expect(mid.cash).toBe(before.cash + 40_000 + b.total);
    expect(mid.count).toBe(before.count + 2);
    // B107: kecha — bugungi to'lovlar kirmaydi; tanlangan sana (bugun) = "Bugun".
    expect((await cashOf('yesterday')).cash).toBe(beforeYesterday.cash);
    const today = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const byDate = await cashOf(`date&date=${today}`);
    expect(byDate).toMatchObject({ period: 'date', date: today, cash: mid.cash });
    expect((await cashOf('date&date=2020-01-01')).cash).toBe(0);
    expect((await as(AGENT1, 'GET', '/agent/cash?period=date&date=2026-13-01')).statusCode).toBe(
      400,
    );
    expect((await cashOf('all')).cash).toBe(beforeAll.cash + 40_000 + b.total);
    // Avansli buyurtma yetkazilmadi → admin bekor qiladi: avans naqddan chiqadi.
    await move(COURIER1, a.id, { to: 'ACCEPTED' }, await versionOf(a.id));
    await move(COURIER1, a.id, { to: 'ON_THE_WAY' }, await versionOf(a.id));
    await move(COURIER1, a.id, { to: 'FAILED', failReason: 'CLOSED' }, await versionOf(a.id));
    const c = await move(
      ADMIN,
      a.id,
      { to: 'CANCELLED', note: 'Magazin yopilgan' },
      await versionOf(a.id),
    );
    expect(c.statusCode, c.body).toBe(200);
    expect((await cashOf('day')).cash).toBe(before.cash + b.total);
  });

  it('sozlama: qabul = yo‘lga chiqish; rasm majburiy; naqd bo‘lmagan to‘lov', async () => {
    await setSetting('courier_accept_is_departure', true);
    await setSetting('courier_photo_required', true);
    await setSetting('courier_signature_mode', 'required');
    try {
      const o = await assigned([{ i: 0, qty: enough(0) }], 'TRANSFER');
      const d = courierTaskDetailSchema.parse(
        (await as(COURIER1, 'GET', `/courier/orders/${o.id}`)).json(),
      );
      expect(d.allowedTransitions).toContain('ON_THE_WAY');
      expect(d.allowedTransitions).not.toContain('ACCEPTED');
      expect(d.cashToCollect).toBe(0);
      const go = await move(COURIER1, o.id, { to: 'ON_THE_WAY' }, o.version);
      expect(go.statusCode, go.body).toBe(200);
      const g = orderDetailSchema.parse(go.json());
      expect(g.events.slice(-2).map((e) => e.to)).toEqual(['ACCEPTED', 'ON_THE_WAY']);
      const v = await versionOf(o.id);
      expect((await move(COURIER1, o.id, { to: 'DELIVERED' }, v)).statusCode).toBe(400);
      expect(
        (await move(COURIER1, o.id, { to: 'DELIVERED', cashCollected: 5000 }, v)).statusCode,
      ).toBe(400);
      const photo = courierFileSchema.parse(
        (
          await as(COURIER1, 'POST', '/courier/proof-photos', JPEG, {
            'content-type': 'image/jpeg',
          })
        ).json(),
      );
      const noSig = await move(COURIER1, o.id, { to: 'DELIVERED', proofPhotoKey: photo.key }, v);
      expect(noSig.statusCode).toBe(400);
      const sig = courierFileSchema.parse(
        (
          await as(COURIER1, 'POST', '/courier/signatures', PNG, { 'content-type': 'image/png' })
        ).json(),
      );
      const ok = await move(
        COURIER1,
        o.id,
        { to: 'DELIVERED', proofPhotoKey: photo.key, signatureKey: sig.key },
        v,
      );
      expect(ok.statusCode, ok.body).toBe(200);
      expect(orderDetailSchema.parse(ok.json()).paymentStatus).toBe('UNPAID');
    } finally {
      await setSetting('courier_accept_is_departure', false);
      await setSetting('courier_photo_required', false);
      await setSetting('courier_signature_mode', 'optional');
    }
  });

  it('holat: Dam / Ishdaman; rasm turi tekshiriladi', async () => {
    const off = await as(COURIER2, 'PATCH', '/courier/status', { status: 'OFF' });
    expect(off.statusCode, off.body).toBe(200);
    expect(
      courierTasksSchema.parse((await as(COURIER2, 'GET', '/courier/orders')).json()).courierStatus,
    ).toBe('OFF');
    // B15: «Ishdaman» — joylashuv kuzatuviga bir martalik rozilik shart.
    const noConsent = await as(COURIER2, 'PATCH', '/courier/status', { status: 'FREE' });
    expect(noConsent.statusCode).toBe(409);
    expect(noConsent.json()).toMatchObject({ error: { code: 'TRACKING_CONSENT_REQUIRED' } });
    const on = await as(COURIER2, 'PATCH', '/courier/status', { status: 'FREE', consent: true });
    expect(on.json()).toEqual({ status: 'FREE' });
    const tasks = courierTasksSchema.parse((await as(COURIER2, 'GET', '/courier/orders')).json());
    expect(tasks.trackingConsent).toBe(true);
    await as(COURIER2, 'PATCH', '/courier/status', { status: 'OFF' });
    // Rozilik eslab qolinadi — keyingi safar so'ralmaydi.
    const again = await as(COURIER2, 'PATCH', '/courier/status', { status: 'FREE' });
    expect(again.json()).toEqual({ status: 'FREE' });
    const bad = await as(COURIER2, 'POST', '/courier/proof-photos', Buffer.from('nope'), {
      'content-type': 'image/jpeg',
    });
    expect(bad.statusCode).toBe(400);
  });
});
