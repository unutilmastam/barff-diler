import {
  authTokenResponseSchema,
  debtDetailSchema,
  debtListSchema,
  tashkentIsoDay,
  addIsoDays,
} from '@barff/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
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
const DAY = 86_400_000;

describe.skipIf(!url)('B57: Qarzlar (MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  const tokens = new Map<string, string>();
  let seq = 0;

  const as = async (key: string, method: 'GET' | 'POST', path: string, payload?: object) => {
    let t = tokens.get(key);
    if (!t) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { phone: phone(key), password: DEFAULT_SEED_PASSWORD },
      });
      expect(res.statusCode, res.body).toBe(200);
      t = authTokenResponseSchema.parse(res.json()).accessToken;
      tokens.set(key, t);
    }
    return app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${t}` },
      ...(payload ? { payload: payload as Record<string, unknown> } : {}),
    });
  };

  const userId = async (key: string) => {
    const [u] = await database.db
      .select({ id: s.users.id })
      .from(s.users)
      .where(eq(s.users.phone, phone(key)));
    if (!u) throw new Error(key);
    return u.id;
  };

  const newShop = async (name: string, agentKey = 'agent1') => {
    const agentId = await userId(agentKey);
    const [tpl] = await database.db.select().from(s.shops).limit(1);
    if (!tpl) throw new Error('seed');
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
      creditLimit: 0,
      minOrderAmount: 1,
      createdBy: agentId,
      assignedAgentId: agentId,
    });
    return { id: res.insertId, publicId };
  };

  const delivered = async (shop: { id: number }, total: number, daysAgo: number) => {
    const agentId = await userId('agent1');
    const courierId = await userId('courier1');
    const at = new Date(Date.now() - daysAgo * DAY);
    seq++;
    const publicId = ulid();
    const [res] = await database.db.insert(s.orders).values({
      publicId,
      number: `D${String(Date.now()).slice(-8)}${String(seq)}`,
      shopId: shop.id,
      agentId,
      createdBy: agentId,
      courierId,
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
    await database.db.insert(s.ledgerEntries).values({
      shopId: shop.id,
      orderId: res.insertId,
      type: 'ORDER_DEBIT',
      amount: -total,
      createdBy: courierId,
      createdAt: at,
    });
    await database.db
      .update(s.shops)
      .set({ balance: sql`${s.shops.balance} - ${total}` })
      .where(eq(s.shops.id, shop.id));
    return publicId;
  };

  const onlyOwnShops = async (on: boolean) => {
    await database.db.delete(s.settings).where(eq(s.settings.key, 'agent_can_see_all_shops'));
    if (on) {
      await database.db.insert(s.settings).values({ key: 'agent_can_see_all_shops', value: false });
    }
  };

  const detail = async (key: string, shopId: string) => {
    const res = await as(key, 'GET', `/debts/${shopId}`);
    expect(res.statusCode, res.body).toBe(200);
    return debtDetailSchema.parse(res.json());
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test' }),
      database: createDatabase(url ?? ''),
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  it('ro‘yxat: qarz, muddat (yetkazilgan + 14 kun), muddati o‘tgani birinchi', async () => {
    const fresh = await newShop('MOCK Yangi qarz market');
    await delivered(fresh, 300_000, 1);
    const old = await newShop('MOCK Eski qarz market');
    await delivered(old, 500_000, 20);

    const res = await as('admin', 'GET', '/debts');
    expect(res.statusCode, res.body).toBe(200);
    const list = debtListSchema.parse(res.json());
    const a = list.items.find((i) => i.shopId === old.publicId);
    const b = list.items.find((i) => i.shopId === fresh.publicId);
    expect(a?.debt).toBe(500_000);
    expect(a?.overdue).toBe(true);
    expect(b?.overdue).toBe(false);
    expect(b?.dueOn).toBe(addIsoDays(tashkentIsoDay(new Date(Date.now() - DAY)), 14));
    expect(list.items.findIndex((i) => i.shopId === old.publicId)).toBeLessThan(
      list.items.findIndex((i) => i.shopId === fresh.publicId),
    );
    const overdue = debtListSchema.parse(
      (await as('warehouse', 'GET', '/debts?filter=overdue')).json(),
    );
    expect(overdue.items.every((i) => i.overdue)).toBe(true);
    // Agent — "hamma magazinlarni ko'radi" o'chiq bo'lsa, faqat o'z magazinlari.
    await onlyOwnShops(true);
    const agentList = debtListSchema.parse((await as('agent2', 'GET', '/debts')).json());
    expect(agentList.items.some((i) => i.shopId === old.publicId)).toBe(false);
    await onlyOwnShops(false);
    expect((await as('courier1', 'GET', '/debts')).statusCode).toBe(403);
  });

  it('omborchi yarmini oladi → qolgani qarz; tarixda kim, qachon', async () => {
    const shop = await newShop('MOCK Yarim market');
    const o1 = await delivered(shop, 200_000, 10);
    await delivered(shop, 100_000, 2);
    const before = await detail('warehouse', shop.publicId);
    expect(before.debt).toBe(300_000);
    expect(before.open).toHaveLength(2);
    expect(before.open[0]?.createdBy?.name).toBe('MOCK Agent Jasur');
    expect(before.accounts).toEqual([]);

    const pay = await as('warehouse', 'POST', `/debts/${shop.publicId}/pay`, {
      amount: 150_000,
      method: 'CASH',
      note: 'Yarmi',
    });
    expect(pay.statusCode, pay.body).toBe(200);
    const after = debtDetailSchema.parse(pay.json());
    expect(after.debt).toBe(150_000);
    // Eng eskisidan: 1-buyurtmadan 150 000 yopildi, 50 000 qoldi.
    expect(after.open.find((o) => o.orderId === o1)?.due).toBe(50_000);
    const p = after.history.find((h) => h.kind === 'PAYMENT');
    expect(p?.amount).toBe(150_000);
    expect(p?.by?.role).toBe('WAREHOUSE');
    expect(p?.note).toContain('qo‘lida');
    expect(after.history.some((h) => h.kind === 'DEBT' && h.by?.role === 'COURIER')).toBe(true);

    // Qarzdan ko'p — 400.
    expect(
      (await as('warehouse', 'POST', `/debts/${shop.publicId}/pay`, { amount: 999_999 }))
        .statusCode,
    ).toBe(400);
    // Admin — kassasiz 400, kassa bilan to'liq yopadi.
    expect(
      (await as('admin', 'POST', `/debts/${shop.publicId}/pay`, { amount: 150_000 })).statusCode,
    ).toBe(400);
    const adminView = await detail('admin', shop.publicId);
    const accountId = adminView.accounts[0]?.id;
    expect(accountId).toBeDefined();
    const close = await as('admin', 'POST', `/debts/${shop.publicId}/pay`, {
      amount: 150_000,
      accountId,
    });
    expect(close.statusCode, close.body).toBe(200);
    const closed = debtDetailSchema.parse(close.json());
    expect(closed.debt).toBe(0);
    expect(closed.open).toHaveLength(0);
  });

  it('muddatni uzaytirish — bitta buyurtma, tarixda eski va yangi sana', async () => {
    const shop = await newShop('MOCK Muddat market');
    const o = await delivered(shop, 120_000, 20);
    const next = addIsoDays(tashkentIsoDay(new Date()), 10);
    const res = await as('agent1', 'POST', `/debts/${shop.publicId}/extend`, {
      orderId: o,
      dueOn: next,
      note: 'Bayramdan keyin',
    });
    expect(res.statusCode, res.body).toBe(200);
    const d = debtDetailSchema.parse(res.json());
    expect(d.open[0]?.dueOn).toBe(next);
    expect(d.open[0]?.extended).toBe(true);
    expect(d.overdue).toBe(false);
    const ev = d.history.find((h) => h.kind === 'EXTEND');
    expect(ev?.dueTo).toBe(next);
    expect(ev?.by?.name).toBe('MOCK Agent Jasur');
    expect(ev?.note).toBe('Bayramdan keyin');
    // O'tgan sana — 400; OWNER — faqat ko'radi.
    const past = addIsoDays(tashkentIsoDay(new Date()), -1);
    expect(
      (await as('admin', 'POST', `/debts/${shop.publicId}/extend`, { dueOn: past })).statusCode,
    ).toBe(400);
    expect(
      (await as('owner', 'POST', `/debts/${shop.publicId}/extend`, { dueOn: next })).statusCode,
    ).toBe(403);
    // Begona agent (faqat o'z magazinlari rejimida) — topilmaydi.
    await onlyOwnShops(true);
    expect((await as('agent2', 'GET', `/debts/${shop.publicId}`)).statusCode).toBe(404);
    await onlyOwnShops(false);
  });
});
