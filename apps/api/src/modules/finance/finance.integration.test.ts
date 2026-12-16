import {
  agentConfigSchema,
  apiErrorSchema,
  authTokenResponseSchema,
  catalogListSchema,
  firstDeliveryDay,
  shopListSchema,
  staffCashHolderSchema,
  staffDebtSchema,
  type AgentConfig,
  type OrderCreate,
  cashAccountSchema,
  debtorListSchema,
  expenseListSchema,
  financeOverviewSchema,
  paymentResultSchema,
  paymentSchema,
  profitSchema,
  reconciliationSchema,
  shopDebtSchema,
  shopFinanceSchema,
  type CashAccount,
} from '@barff/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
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
const ADMIN = phone('admin');
const MANAGER = phone('manager');
const ACCOUNTANT = phone('accountant');
const OWNER = phone('owner');
const AGENT1 = phone('agent1');
const DAY = 86_400_000;

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);

describe.skipIf(!url)('Moliya (B17, MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  const tokens = new Map<string, string>();
  let cashId = 0;
  let bankId = 0;
  let seq = 0;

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

  /** Yangi toza magazin (qarzsiz). */
  const newShop = async (name: string, creditLimit = 0) => {
    const [agent] = await database.db
      .select({ id: s.users.id })
      .from(s.users)
      .where(eq(s.users.phone, AGENT1));
    const [tpl] = await database.db.select().from(s.shops).limit(1);
    if (!tpl || !agent) throw new Error('seed');
    const publicId = ulid();
    const [res] = await database.db.insert(s.shops).values({
      publicId,
      name,
      ownerFullName: 'MOCK Egasi',
      ownerPhone: `+9989${String(10_000_000 + Math.floor(Math.random() * 89_999_999))}`,
      addressText: tpl.addressText,
      lat: tpl.lat,
      lng: tpl.lng,
      region: tpl.region,
      district: tpl.district,
      priceListId: tpl.priceListId,
      creditLimit,
      minOrderAmount: 1,
      createdBy: agent.id,
      assignedAgentId: agent.id,
    });
    return { id: res.insertId, publicId };
  };

  /** Yetkazilgan, to'lanmagan buyurtma (qarz yozuvi bilan) — `daysAgo` kun oldin. */
  const delivered = async (
    shop: { id: number },
    total: number,
    daysAgo = 0,
    productId?: number,
  ) => {
    const [admin] = await database.db
      .select({ id: s.users.id })
      .from(s.users)
      .where(eq(s.users.phone, ADMIN));
    const at = new Date(Date.now() - daysAgo * DAY);
    seq++;
    const [res] = await database.db.insert(s.orders).values({
      publicId: ulid(),
      number: `F${String(Date.now()).slice(-8)}${String(seq)}`,
      shopId: shop.id,
      createdBy: admin?.id ?? 1,
      status: 'DELIVERED',
      addressSnapshot: {
        label: 'MOCK',
        addressText: 'MOCK',
        landmark: null,
        lat: 41.3,
        lng: 69.2,
        contactName: null,
        contactPhone: null,
      },
      deliveryDate: at.toISOString().slice(0, 10),
      deliverySlot: '09:00-12:00',
      paymentMethod: 'CREDIT',
      subtotal: total,
      total,
      deliveredAt: at,
    });
    if (productId) {
      await database.db.insert(s.orderItems).values({
        orderId: res.insertId,
        productId,
        productSnapshot: { slug: 'x', nameUz: 'x', nameRu: 'x', volumeMl: 1000, imageUrl: 'x' },
        qtyPacks: 2,
        packSize: 6,
        unitPrice: total / 2,
        lineTotal: total,
      });
    }
    await database.db.insert(s.ledgerEntries).values({
      shopId: shop.id,
      orderId: res.insertId,
      type: 'ORDER_DEBIT',
      amount: -total,
      createdAt: at,
    });
    await database.db
      .update(s.shops)
      .set({ balance: sql`${s.shops.balance} - ${total}` })
      .where(eq(s.shops.id, shop.id));
    const [o] = await database.db.select().from(s.orders).where(eq(s.orders.id, res.insertId));
    if (!o) throw new Error('order');
    return o;
  };

  let product = { id: '', packPrice: 0 };
  let cfg: AgentConfig;
  let delivery = '';

  /** Diler "Qarzga" buyurtma beradi: null — qabul qilindi, aks holda xato kodi. */
  const orderCode = async (shopPublicId: string): Promise<string | null> => {
    const res = await as(AGENT1, 'POST', '/orders', {
      clientId: ulid(),
      shopId: shopPublicId,
      items: [{ productId: product.id, qtyPacks: 2 }],
      deliveryDate: delivery,
      deliverySlot: cfg.deliverySlots[0] ?? '09:00-12:00',
      paymentMethod: 'CREDIT',
    } satisfies OrderCreate);
    if (res.statusCode === 201) return null;
    return apiErrorSchema.parse(res.json()).error.code;
  };

  const balanceOf = async (shopId: number) => {
    const [r] = await database.db
      .select({ b: s.shops.balance })
      .from(s.shops)
      .where(eq(s.shops.id, shopId));
    const [l] = await database.db
      .select({ n: sql<string>`COALESCE(SUM(${s.ledgerEntries.amount}), 0)` })
      .from(s.ledgerEntries)
      .where(eq(s.ledgerEntries.shopId, shopId));
    return { cache: r?.b ?? NaN, ledger: Number(l?.n ?? NaN) };
  };

  const accounts = async (): Promise<CashAccount[]> =>
    z.array(cashAccountSchema).parse((await as(ADMIN, 'GET', '/admin/cash-accounts')).json());

  const cashInvariant = async () => {
    const rows = await database.db
      .select({
        id: s.cashAccounts.id,
        balance: s.cashAccounts.balance,
        sum: sql<string>`(SELECT COALESCE(SUM(m.amount), 0) FROM cash_movements m WHERE m.cash_account_id = cash_accounts.id)`,
      })
      .from(s.cashAccounts);
    for (const r of rows) expect(r.balance).toBe(Number(r.sum));
  };

  const paidOf = async (orderId: number) => {
    const [o] = await database.db
      .select({ paid: s.orders.paidAmount, status: s.orders.paymentStatus })
      .from(s.orders)
      .where(eq(s.orders.id, orderId));
    return o;
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-b17-')) }),
      database: createDatabase(url ?? ''),
    });
    await app.ready();
    const acc = await accounts();
    cashId = acc.find((a) => a.type === 'CASH')?.id ?? 0;
    bankId = acc.find((a) => a.type === 'BANK')?.id ?? 0;
    expect(cashId).toBeGreaterThan(0);
    expect(bankId).toBeGreaterThan(0);
    cfg = agentConfigSchema.parse((await as(AGENT1, 'GET', '/agent/config')).json());
    delivery = firstDeliveryDay(new Date(), cfg) ?? '';
    await database.db.update(s.stock).set({ onHand: 500, reserved: 0 });
    const shops = shopListSchema.parse((await as(AGENT1, 'GET', '/shops?sort=name')).json());
    const cat = catalogListSchema.parse(
      (await as(AGENT1, 'GET', `/products?shopId=${shops.items[0]?.id ?? ''}`)).json(),
    );
    const p = cat.items.find((x) => x.packPrice !== null && x.availability !== 'OUT');
    product = { id: p?.id ?? '', packPrice: p?.packPrice ?? 0 };
    expect(product.packPrice).toBeGreaterThan(0);
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  it('FIFO: eski buyurtmadan yopiladi, ortig‘i avans; balans = SUM(ledger); kassa = SUM(harakat)', async () => {
    const shop = await newShop('MOCK FIFO market');
    const o1 = await delivered(shop, 300_000, 10);
    const o2 = await delivered(shop, 200_000, 2);
    const debt = shopDebtSchema.parse(
      (await as(ADMIN, 'GET', `/admin/shops/${shop.publicId}/debt`)).json(),
    );
    expect(debt.debt).toBe(500_000);
    expect(debt.openOrders.map((o) => o.number)).toEqual([o1.number, o2.number]);

    const res = await as(MANAGER, 'POST', '/admin/payments', {
      shopId: shop.publicId,
      amount: 400_000,
      method: 'CASH',
      accountId: cashId,
    });
    expect(res.statusCode, res.body).toBe(201);
    const r = paymentResultSchema.parse(res.json());
    expect(r.debt).toBe(100_000);
    expect(r.payment.orders).toEqual([o1.number, o2.number]);
    expect(await paidOf(o1.id)).toEqual({ paid: 300_000, status: 'PAID' });
    expect(await paidOf(o2.id)).toEqual({ paid: 100_000, status: 'PARTIAL' });

    // Ortiqcha to'lov — avans
    const more = paymentResultSchema.parse(
      (
        await as(ACCOUNTANT, 'POST', '/admin/payments', {
          shopId: shop.publicId,
          amount: 150_000,
          method: 'TRANSFER',
          accountId: bankId,
        })
      ).json(),
    );
    expect(more.debt).toBe(0);
    expect(more.advance).toBe(50_000);
    expect(await paidOf(o2.id)).toEqual({ paid: 200_000, status: 'PAID' });

    const b = await balanceOf(shop.id);
    expect(b.cache).toBe(50_000);
    expect(b.ledger).toBe(b.cache);
    await cashInvariant();
    const acc = await accounts();
    expect(acc.find((a) => a.id === cashId)?.balance).toBeGreaterThanOrEqual(400_000);
  });

  it('qo‘lda taqsimlash: noto‘g‘ri summa 400; to‘g‘ri — tanlangan buyurtmaga', async () => {
    const shop = await newShop('MOCK Manual market');
    await delivered(shop, 100_000, 5);
    const o2 = await delivered(shop, 80_000, 1);
    const bad = await as(ADMIN, 'POST', '/admin/payments', {
      shopId: shop.publicId,
      amount: 50_000,
      method: 'CASH',
      accountId: cashId,
      allocation: { mode: 'MANUAL', items: [{ orderId: o2.publicId, amount: 90_000 }] },
    });
    expect(bad.statusCode).toBe(400);
    const ok = await as(ADMIN, 'POST', '/admin/payments', {
      shopId: shop.publicId,
      amount: 50_000,
      method: 'CASH',
      accountId: cashId,
      allocation: { mode: 'MANUAL', items: [{ orderId: o2.publicId, amount: 50_000 }] },
    });
    expect(ok.statusCode, ok.body).toBe(201);
    expect(await paidOf(o2.id)).toEqual({ paid: 50_000, status: 'PARTIAL' });
  });

  it('storno: teskari yozuv, buyurtma va kassa qaytadi; ikki marta — 409; MANAGER — 403', async () => {
    const shop = await newShop('MOCK Storno market');
    const o = await delivered(shop, 120_000, 3);
    const before = (await accounts()).find((a) => a.id === cashId)?.balance ?? 0;
    const p = paymentResultSchema.parse(
      (
        await as(ADMIN, 'POST', '/admin/payments', {
          shopId: shop.publicId,
          amount: 120_000,
          method: 'CASH',
          accountId: cashId,
        })
      ).json(),
    ).payment;
    expect(await paidOf(o.id)).toEqual({ paid: 120_000, status: 'PAID' });

    const path = `/admin/payments/${String(p.id)}/reverse`;
    expect((await as(MANAGER, 'POST', path, { reason: 'Xato kiritildi' })).statusCode).toBe(403);
    expect((await as(ADMIN, 'POST', path, { reason: '' })).statusCode).toBe(400);
    const rv = await as(ACCOUNTANT, 'POST', path, { reason: 'Xato kiritildi' });
    expect(rv.statusCode, rv.body).toBe(200);
    const after = paymentSchema.parse(rv.json());
    expect(after.reversed).toBe(true);
    expect(after.reverseReason).toBe('Xato kiritildi');
    expect((await as(ADMIN, 'POST', path, { reason: 'Yana bir bor' })).statusCode).toBe(409);

    expect(await paidOf(o.id)).toEqual({ paid: 0, status: 'UNPAID' });
    const b = await balanceOf(shop.id);
    expect(b.cache).toBe(-120_000);
    expect(b.ledger).toBe(-120_000);
    expect((await accounts()).find((a) => a.id === cashId)?.balance).toBe(before);
    await cashInvariant();
    const rows = await database.db
      .select()
      .from(s.ledgerEntries)
      .where(and(eq(s.ledgerEntries.shopId, shop.id), eq(s.ledgerEntries.type, 'REVERSAL')));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.reversalOfId).toBe(p.id);

    // Kvitansiya PDF
    const pdf = await as(MANAGER, 'GET', `/admin/payments/${String(p.id)}/receipt.pdf`);
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('kredit limiti chegarasi va "Qarzga" bloklash', async () => {
    const shop = await newShop('MOCK Limit market', 500_000);
    await delivered(shop, 300_000, 1);
    const limitFor = async (creditLimit: number, creditBlocked = false) => {
      await database.db
        .update(s.shops)
        .set({ creditLimit, creditBlocked })
        .where(eq(s.shops.id, shop.id));
    };
    const own = catalogListSchema.parse(
      (await as(AGENT1, 'GET', `/products?shopId=${shop.publicId}`)).json(),
    );
    const total = (own.items.find((x) => x.id === product.id)?.packPrice ?? 0) * 2;
    expect(total).toBeGreaterThan(0);
    await limitFor(300_000 + total - 1);
    expect(await orderCode(shop.publicId)).toBe('CREDIT_LIMIT_EXCEEDED');
    await limitFor(300_000 + total);
    expect(await orderCode(shop.publicId)).toBeNull();
    // Endi kutilayotgan buyurtma ham limitni band qiladi
    expect(await orderCode(shop.publicId)).toBe('CREDIT_LIMIT_EXCEEDED');
    await limitFor(10_000_000);

    expect(
      (await as(MANAGER, 'PATCH', `/admin/debtors/${shop.publicId}`, { creditBlocked: true }))
        .statusCode,
    ).toBe(403);
    const blk = await as(ADMIN, 'PATCH', `/admin/debtors/${shop.publicId}`, {
      creditBlocked: true,
    });
    expect(blk.statusCode, blk.body).toBe(204);
    expect(await orderCode(shop.publicId)).toBe('CREDIT_BLOCKED');
    await as(ADMIN, 'PATCH', `/admin/debtors/${shop.publicId}`, { creditBlocked: false });
    expect(await orderCode(shop.publicId)).toBeNull();

    // N kundan eski qarz — avtomatik yopiladi
    const old = await newShop('MOCK Eski qarz', 10_000_000);
    await delivered(old, 50_000, 40);
    const set = await as(ADMIN, 'PUT', '/admin/finance/settings', {
      creditTermDays: 14,
      creditBlockDays: 30,
    });
    expect(set.statusCode, set.body).toBe(200);
    expect(await orderCode(old.publicId)).toBe('CREDIT_BLOCKED');
    await as(ADMIN, 'PUT', '/admin/finance/settings', {
      creditTermDays: 14,
      creditBlockDays: null,
    });
    expect(await orderCode(old.publicId)).toBeNull();

    const d = debtorListSchema.parse(
      (await as(MANAGER, 'GET', '/admin/debtors?filter=overdue')).json(),
    );
    expect(d.items.some((x) => x.shopId === old.publicId && x.overdue)).toBe(true);
    expect(d.items.some((x) => x.shopId === shop.publicId)).toBe(false);
    const rm = await as(MANAGER, 'POST', `/admin/debtors/${old.publicId}/remind`);
    expect(rm.statusCode, rm.body).toBe(200);
    expect(z.object({ sent: z.number() }).parse(rm.json()).sent).toBe(1);
  });

  it('B64: agent qo‘lidagi naqd → kassaga; kam bo‘lsa xodim qarzi, qaytarilsa kassaga', async () => {
    const shop = await newShop('MOCK B64 magazin', 10_000_000);
    const total = product.packPrice * 2;
    const half = Math.floor(total / 2);
    const res = await as(AGENT1, 'POST', '/orders', {
      clientId: ulid(),
      shopId: shop.publicId,
      items: [{ productId: product.id, qtyPacks: 2 }],
      deliveryDate: delivery,
      deliverySlot: cfg.deliverySlots[0] ?? '09:00-12:00',
      paymentMethod: 'CREDIT',
      prepaid: { method: 'CASH', amount: half },
    } satisfies OrderCreate);
    expect(res.statusCode, res.body).toBe(201);

    const holders = async () =>
      z.array(staffCashHolderSchema).parse((await as(ADMIN, 'GET', '/admin/staff-cash')).json());
    const mine = (await holders()).find((h) => h.name === 'MOCK Agent Jasur');
    expect(mine?.role).toBe('AGENT');
    expect(mine?.expected).toBeGreaterThanOrEqual(half);
    const expected = mine?.expected ?? 0;
    const agentId = mine?.userId ?? '';
    expect((await as(AGENT1, 'GET', '/admin/staff-cash')).statusCode).toBe(403);
    expect((await as(MANAGER, 'GET', '/admin/staff-cash')).statusCode).toBe(200);

    const before = (await accounts()).find((a) => a.id === cashId)?.balance ?? 0;
    // Farq bor, izoh yo'q — 400.
    expect(
      (
        await as(ADMIN, 'POST', `/admin/staff-cash/${agentId}/handover`, {
          counted: expected - 3000,
        })
      ).statusCode,
    ).toBe(400);
    const ho = await as(ADMIN, 'POST', `/admin/staff-cash/${agentId}/handover`, {
      counted: expected - 3000,
      note: 'MOCK yo‘lda sarfladi',
    });
    expect(ho.statusCode, ho.body).toBe(200);
    expect(ho.json()).toEqual({ expected, counted: expected - 3000, debt: 3000 });
    expect((await accounts()).find((a) => a.id === cashId)?.balance).toBe(before + expected - 3000);
    expect((await holders()).some((h) => h.userId === agentId)).toBe(false);
    expect((await as(ADMIN, 'POST', `/admin/staff-cash/${agentId}/handover`, {})).statusCode).toBe(
      409,
    );

    const debtOf = async () =>
      z
        .array(staffDebtSchema)
        .parse((await as(ADMIN, 'GET', '/admin/staff-debts')).json())
        .find((d) => d.userId === agentId);
    expect((await debtOf())?.outstanding).toBe(3000);
    expect((await debtOf())?.items[0]?.note).toContain('MOCK yo‘lda sarfladi');
    // Ko'p summa — 400; qisman — qoldiq; to'liq — ro'yxatdan chiqadi.
    expect(
      (await as(ADMIN, 'POST', `/admin/staff-debts/${agentId}/pay`, { amount: 5000 })).statusCode,
    ).toBe(400);
    expect(
      (await as(OWNER, 'POST', `/admin/staff-debts/${agentId}/pay`, { amount: 1000 })).statusCode,
    ).toBe(403);
    const p1 = await as(ADMIN, 'POST', `/admin/staff-debts/${agentId}/pay`, { amount: 1000 });
    expect(p1.json()).toEqual({ outstanding: 2000 });
    expect((await debtOf())?.outstanding).toBe(2000);
    await as(ADMIN, 'POST', `/admin/staff-debts/${agentId}/pay`, { amount: 2000, note: 'MOCK' });
    expect(await debtOf()).toBeUndefined();
    expect((await accounts()).find((a) => a.id === cashId)?.balance).toBe(before + expected);
    await cashInvariant();
  });

  it('kassa: o‘tkazma, manfiy bo‘lmaydi, kun yopish (farqda izoh), Z-hisobot', async () => {
    const acc = await accounts();
    const cash = acc.find((a) => a.id === cashId)?.balance ?? 0;
    expect(cash).toBeGreaterThan(0);
    const tooMuch = await as(ADMIN, 'POST', '/admin/cash-transfers', {
      fromId: cashId,
      toId: bankId,
      amount: cash + 1,
    });
    expect(tooMuch.statusCode).toBe(422);
    expect(
      (
        await as(MANAGER, 'POST', '/admin/cash-transfers', {
          fromId: cashId,
          toId: bankId,
          amount: 1,
        })
      ).statusCode,
    ).toBe(403);
    const tr = await as(ADMIN, 'POST', '/admin/cash-transfers', {
      fromId: cashId,
      toId: bankId,
      amount: 10_000,
    });
    expect(tr.statusCode, tr.body).toBe(200);
    await cashInvariant();

    const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
    const pv = await as(
      ADMIN,
      'GET',
      `/admin/cash-closings/preview?accountId=${String(cashId)}&date=${today}`,
    );
    expect(pv.statusCode, pv.body).toBe(200);
    const preview = z.object({ closing: z.number(), closed: z.boolean() }).parse(pv.json());
    expect(preview.closing).toBe(cash - 10_000);
    expect(
      (
        await as(ADMIN, 'POST', '/admin/cash-closings', {
          accountId: cashId,
          date: today,
          counted: preview.closing - 500,
        })
      ).statusCode,
    ).toBe(400);
    const cl = await as(ACCOUNTANT, 'POST', '/admin/cash-closings', {
      accountId: cashId,
      date: today,
      counted: preview.closing - 500,
      note: 'Mayda pul yetmadi',
    });
    expect(cl.statusCode, cl.body).toBe(201);
    const closing = z.object({ id: z.number(), diff: z.number() }).parse(cl.json());
    expect(closing.diff).toBe(-500);
    expect(
      (
        await as(ADMIN, 'POST', '/admin/cash-closings', {
          accountId: cashId,
          date: today,
          counted: preview.closing,
        })
      ).statusCode,
    ).toBe(409);
    const z1 = await as(OWNER, 'GET', `/admin/cash-closings/${String(closing.id)}/report.pdf`);
    expect(z1.statusCode).toBe(200);
    expect(z1.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('xarajat: chek rasmi, kassadan chiqim, bekor qilish — qaytadi; OWNER yozolmaydi', async () => {
    const cat = z
      .array(z.object({ id: z.number(), name: z.string() }))
      .parse((await as(ADMIN, 'GET', '/admin/expense-categories')).json());
    expect(cat.length).toBe(8);
    const up = await as(ADMIN, 'POST', '/admin/expenses/receipt', JPEG, {
      'content-type': 'image/jpeg',
    });
    expect(up.statusCode, up.body).toBe(201);
    const key = z.object({ key: z.string() }).parse(up.json()).key;
    const before = (await accounts()).find((a) => a.id === bankId)?.balance ?? 0;
    const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
    const body = {
      categoryId: cat[0]?.id ?? 0,
      accountId: bankId,
      amount: 5_000,
      spentAt: today,
      note: 'MOCK yoqilg‘i',
      receiptKey: key,
    };
    expect((await as(OWNER, 'POST', '/admin/expenses', body)).statusCode).toBe(403);
    const big = await as(ADMIN, 'POST', '/admin/expenses', { ...body, amount: before + 1 });
    expect(big.statusCode).toBe(422);
    const ok = await as(ADMIN, 'POST', '/admin/expenses', body);
    expect(ok.statusCode, ok.body).toBe(201);
    expect((await accounts()).find((a) => a.id === bankId)?.balance).toBe(before - 5_000);
    const list = expenseListSchema.parse((await as(OWNER, 'GET', '/admin/expenses')).json());
    const e = list.items.find((x) => x.note === 'MOCK yoqilg‘i');
    expect(e?.receiptUrl).toContain('/files/expenses/');
    expect(list.total).toBeGreaterThanOrEqual(5_000);
    const img = await as(ADMIN, 'GET', `/files/expenses/${key.split('/')[1] ?? ''}`);
    expect(img.statusCode).toBe(200);
    const c = await as(ADMIN, 'POST', `/admin/expenses/${String(e?.id ?? 0)}/cancel`, {
      reason: 'Xato',
    });
    expect(c.statusCode, c.body).toBe(204);
    expect((await accounts()).find((a) => a.id === bankId)?.balance).toBe(before);
    await cashInvariant();
  });

  it('foyda: tannarx yo‘q bo‘lsa hisoblanmaydi; bor bo‘lsa — tushum − tannarx − xarajat', async () => {
    const [product] = await database.db
      .select({ id: s.products.id, publicId: s.products.publicId })
      .from(s.products)
      .where(isNull(s.products.costPrice))
      .limit(1);
    const shop = await newShop('MOCK Foyda market');
    await delivered(shop, 100_000, 0, product?.id);
    const p1 = profitSchema.parse((await as(OWNER, 'GET', '/admin/finance/profit')).json());
    expect(p1.cost).toBeNull();
    expect(p1.net).toBeNull();
    expect(p1.costMissing.some((m) => m.productId === product?.publicId)).toBe(true);

    await database.db.update(s.products).set({ costPrice: 30_000 });
    const p2 = profitSchema.parse((await as(OWNER, 'GET', '/admin/finance/profit')).json());
    expect(p2.cost).not.toBeNull();
    const row = p2.byProduct.find((x) => x.productId === product?.publicId);
    expect(row?.packs).toBe(2);
    expect(row?.cost).toBe(60_000);
    expect(p2.net).toBe(p2.revenue - (p2.cost ?? 0) - p2.expenses);
    expect((await as(MANAGER, 'GET', '/admin/finance/profit')).statusCode).toBe(403);
  });

  it('umumiy, akt-sverka (JSON/PDF/Excel), Diler magazin moliyasi, hisobotlar; ruxsatlar', async () => {
    const shop = await newShop('MOCK Akt market', 1_000_000);
    await delivered(shop, 200_000, 3);
    await as(ADMIN, 'POST', '/admin/payments', {
      shopId: shop.publicId,
      amount: 50_000,
      method: 'CASH',
      accountId: cashId,
    });
    const ov = await as(OWNER, 'GET', '/admin/finance/overview');
    expect(ov.statusCode, ov.body).toBe(200);
    const o = financeOverviewSchema.parse(ov.json());
    expect(o.kpi.debtTotal).toBeGreaterThanOrEqual(150_000);
    expect(o.aging.reduce((a, x) => a + x.amount, 0)).toBe(
      (
        await database.db
          .select({
            n: sql<string>`COALESCE(SUM(${s.orders.total} - ${s.orders.paidAmount}), 0)`,
          })
          .from(s.orders)
          .where(
            and(
              eq(s.orders.status, 'DELIVERED'),
              sql`${s.orders.total} > ${s.orders.paidAmount}`,
              isNull(s.orders.deletedAt),
            ),
          )
      ).map((r) => Number(r.n))[0],
    );
    expect((await as(MANAGER, 'GET', '/admin/finance/overview')).statusCode).toBe(403);
    expect((await as(AGENT1, 'GET', '/admin/payments')).statusCode).toBe(403);

    const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
    const from = new Date(Date.now() - 30 * DAY).toISOString().slice(0, 10);
    const rec = reconciliationSchema.parse(
      (
        await as(
          MANAGER,
          'GET',
          `/admin/shops/${shop.publicId}/reconciliation?from=${from}&to=${today}`,
        )
      ).json(),
    );
    expect(rec.opening).toBe(0);
    expect(rec.totalDebit).toBe(200_000);
    expect(rec.totalCredit).toBe(50_000);
    expect(rec.closing).toBe(-150_000);
    const xl = await as(
      ADMIN,
      'GET',
      `/admin/shops/${shop.publicId}/reconciliation?from=${from}&to=${today}&format=xlsx`,
    );
    expect(xl.statusCode).toBe(200);
    expect(xl.rawPayload.subarray(0, 2).toString()).toBe('PK');

    const fin = await as(AGENT1, 'GET', `/shops/${shop.publicId}/finance`);
    expect(fin.statusCode, fin.body).toBe(200);
    const f = shopFinanceSchema.parse(fin.json());
    expect(f.debt).toBe(150_000);
    expect(f.available).toBe(850_000);
    expect(f.rows[0]?.kind).toBe('PAYMENT');
    const pdf = await as(
      AGENT1,
      'GET',
      `/shops/${shop.publicId}/reconciliation.pdf?from=${from}&to=${today}`,
    );
    expect(pdf.statusCode).toBe(200);
    expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');

    for (const kind of [
      'cash-daily',
      'revenue',
      'shops',
      'aging',
      'expenses',
      'courier-cash',
      'profit',
    ]) {
      const r = await as(ACCOUNTANT, 'GET', `/admin/finance/reports/${kind}?format=xlsx`);
      expect(r.statusCode, `${kind}: ${r.body}`).toBe(200);
    }
    const rp = await as(OWNER, 'GET', '/admin/finance/reports/aging?format=pdf');
    expect(rp.statusCode).toBe(200);
    expect(rp.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
  });
});
