import {
  activityFeedSchema,
  activityRankingSchema,
  activitySummarySchema,
  activityUserDaySchema,
  adminShopDetailSchema,
  adminShopListSchema,
  agentBoardSchema,
  agentConfigSchema,
  auditListSchema,
  authTokenResponseSchema,
  catalogListSchema,
  dashboardSchema,
  firstDeliveryDay,
  mapOrdersSchema,
  reportViewSchema,
  shopListSchema,
  shopMapSchema,
  shopPatchResponseSchema,
  shopRequestListSchema,
  type OrderCreate,
} from '@barff/shared';
import { eq, sql } from 'drizzle-orm';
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
import { dailyAdminText } from '../notify/reports';
import { shopTone, volumeLevel } from './map';
import { slotEnd } from './activity';

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const ADMIN = phone('admin');
const MANAGER = phone('manager');
const OWNER = phone('owner');
const ACCOUNTANT = phone('accountant');
const WAREHOUSE = phone('warehouse');
const AGENT1 = phone('agent1');
const AGENT2 = phone('agent2');
const DAY = 86_400_000;

describe('Xarita rangi va o‘lchami (sof)', () => {
  it('shopTone: bloklangan > muddati o‘tgan/limitdan oshgan > qarz > yangi > yaxshi', () => {
    const base = { blocked: false, debt: 0, creditLimit: 100, overdue: false, isNew: false };
    expect(shopTone(base)).toBe('ok');
    expect(shopTone({ ...base, isNew: true })).toBe('new');
    expect(shopTone({ ...base, debt: 50 })).toBe('debt');
    expect(shopTone({ ...base, debt: 150 })).toBe('overdue');
    expect(shopTone({ ...base, debt: 50, overdue: true })).toBe('overdue');
    expect(shopTone({ ...base, debt: 50, blocked: true })).toBe('blocked');
  });
  it('volumeLevel va slotEnd', () => {
    expect(volumeLevel(0)).toBe(1);
    expect(volumeLevel(3_000_000)).toBe(2);
    expect(volumeLevel(10_000_000)).toBe(3);
    // 13:00 Toshkent = 08:00 UTC
    expect(slotEnd('2026-12-10', '09:00-13:00')?.toISOString()).toBe('2026-12-10T08:00:00.000Z');
    expect(slotEnd('2026-12-10', 'x')).toBeNull();
  });
});

describe.skipIf(!url)('Boshqaruv: dashboard, faoliyat, xarita, hisobotlar (B18, MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  const tokens = new Map<string, string>();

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
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    payload?: Record<string, unknown>,
  ) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${await token(p)}` },
      ...(payload === undefined ? {} : { payload }),
    });

  let shopA = '';
  let agent1Id = '';

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-b18-')) }),
      database: createDatabase(url ?? ''),
    });
    await app.ready();
    await database.db.update(s.stock).set({ onHand: 500, reserved: 0 });
    const [a1] = await database.db
      .select({ id: s.users.publicId })
      .from(s.users)
      .where(eq(s.users.phone, AGENT1));
    agent1Id = a1?.id ?? '';
    // Agent 1 buyurtma oladi (faoliyat jurnali va order_events yoziladi).
    const cfg = agentConfigSchema.parse((await as(AGENT1, 'GET', '/agent/config')).json());
    const shops = shopListSchema.parse((await as(AGENT1, 'GET', '/shops?sort=name')).json());
    shopA = shops.items[0]?.id ?? '';
    const cat = catalogListSchema.parse(
      (await as(AGENT1, 'GET', `/products?shopId=${shopA}`)).json(),
    );
    const p = cat.items.find((x) => x.packPrice !== null && x.availability !== 'OUT');
    const res = await as(AGENT1, 'POST', '/orders', {
      clientId: ulid(),
      shopId: shopA,
      items: [{ productId: p?.id ?? '', qtyPacks: 6 }],
      deliveryDate: firstDeliveryDay(new Date(), cfg) ?? '',
      deliverySlot: cfg.deliverySlots[0] ?? '09:00-12:00',
      paymentMethod: 'CASH',
    } satisfies OrderCreate);
    expect(res.statusCode, res.body).toBe(201);
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  it('rollar: omborchi va diler ko‘rmaydi; direktor ko‘radi, lekin tahrirlay olmaydi', async () => {
    expect((await as(WAREHOUSE, 'GET', '/admin/dashboard')).statusCode).toBe(403);
    expect((await as(AGENT1, 'GET', '/admin/activity/summary')).statusCode).toBe(403);
    expect((await as(OWNER, 'GET', '/admin/dashboard')).statusCode).toBe(200);
    expect((await as(ACCOUNTANT, 'GET', '/admin/reports/sales-daily')).statusCode).toBe(200);
    expect(
      (await as(OWNER, 'PATCH', `/admin/shops/${shopA}`, { status: 'BLOCKED' })).statusCode,
    ).toBe(403);
    expect((await as(MANAGER, 'GET', '/admin/audit')).statusCode).toBe(403);
    expect((await as(OWNER, 'GET', '/admin/audit')).statusCode).toBe(200);
  });

  it('bosh sahifa: KPI, grafik, top magazin/mahsulot, mini-xarita', async () => {
    const d = dashboardSchema.parse((await as(ADMIN, 'GET', '/admin/dashboard?days=30')).json());
    expect(d.series).toHaveLength(30);
    expect(d.kpi.todayOrders).toBeGreaterThanOrEqual(1);
    expect(d.kpi.todaySales).toBeGreaterThan(0);
    expect(d.kpi.newOrders + d.kpi.inWarehouse).toBeGreaterThanOrEqual(1);
    expect(d.series.at(-1)?.sales).toBe(d.kpi.todaySales);
    expect(d.topShops[0]?.id).toBe(shopA);
    expect(d.topProducts[0]?.packs).toBeGreaterThanOrEqual(3);
    expect(d.map.total).toBeGreaterThan(0);
  });

  it('faoliyat: jami, diler kartasi, xodim kuni, lenta, reyting, eksport', async () => {
    const sm = activitySummarySchema.parse(
      (await as(ADMIN, 'GET', '/admin/activity/summary')).json(),
    );
    expect(sm.totals.orders).toBeGreaterThanOrEqual(1);
    const me = sm.users.find((u) => u.id === agent1Id);
    expect(me?.group).toBe('AGENT');
    expect(me?.metrics.orders).toBe(1);
    expect(me?.metrics.shopsVisited).toBe(1);
    expect(me?.metrics.amount).toBe(sm.totals.amount);
    expect(me?.firstAt).not.toBeNull();
    expect(me?.hours.reduce((a, x) => a + x, 0)).toBe(me?.actions);

    const only = activitySummarySchema.parse(
      (await as(ADMIN, 'GET', '/admin/activity/summary?group=COURIER')).json(),
    );
    expect(only.users.every((u) => u.group === 'COURIER')).toBe(true);

    const day = activityUserDaySchema.parse(
      (await as(ADMIN, 'GET', `/admin/activity/users/${agent1Id}`)).json(),
    );
    expect(day.orders).toHaveLength(1);
    expect(day.timeline.some((e) => e.action === 'ORDER_CREATED')).toBe(true);
    expect(day.visits[0]?.shopId).toBe(shopA);

    const feed = activityFeedSchema.parse(
      (await as(ADMIN, 'GET', `/admin/activity/feed?userId=${agent1Id}`)).json(),
    );
    expect(feed.items[0]?.userId).toBe(agent1Id);
    const later = activityFeedSchema.parse(
      (
        await as(ADMIN, 'GET', `/admin/activity/feed?since=${encodeURIComponent(feed.serverTime)}`)
      ).json(),
    );
    expect(later.items).toHaveLength(0);
    expect((await as(ADMIN, 'GET', '/admin/activity/feed?action=NOPE')).statusCode).toBe(400);

    const rank = activityRankingSchema.parse(
      (await as(ADMIN, 'GET', '/admin/activity/ranking?period=week')).json(),
    );
    expect(rank.agents[0]?.id).toBe(agent1Id);

    const pdf = await as(ADMIN, 'GET', '/admin/activity/export?format=pdf');
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    const xlsx = await as(ADMIN, 'GET', '/admin/activity/export?format=xlsx');
    expect(xlsx.rawPayload.subarray(0, 2).toString()).toBe('PK');

    expect(await dailyAdminText(database.db, new Date())).toContain('Eng faol dilerlar');
  });

  it('xarita: rang (muddati o‘tgan qarz), o‘lcham, eksport, kun buyurtmalari', async () => {
    const [shop] = await database.db.select().from(s.shops).where(eq(s.shops.publicId, shopA));
    if (!shop) throw new Error('shop');
    // 40 kunlik to'lanmagan yetkazish — muddati o'tgan.
    const at = new Date(Date.now() - 40 * DAY);
    await database.db.insert(s.orders).values({
      publicId: ulid(),
      number: `M${String(Date.now()).slice(-9)}`,
      shopId: shop.id,
      createdBy: shop.createdBy ?? 1,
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
      subtotal: 700_000,
      total: 700_000,
      deliveredAt: at,
      createdAt: at,
    });
    await database.db
      .update(s.shops)
      .set({ balance: sql`${s.shops.balance} - 700000`, creditLimit: 5_000_000 })
      .where(eq(s.shops.id, shop.id));
    const map = shopMapSchema.parse((await as(MANAGER, 'GET', '/admin/shops/map')).json());
    const a = map.items.find((x) => x.id === shopA);
    expect(a?.tone).toBe('overdue');
    expect(a?.debt).toBeGreaterThanOrEqual(700_000);
    expect(map.sleepDays).toBe(14);

    const ex = await as(ADMIN, 'GET', '/admin/shops/map/export?debt=overdue');
    expect(ex.statusCode).toBe(200);
    expect(ex.rawPayload.subarray(0, 2).toString()).toBe('PK');

    const orders = mapOrdersSchema.parse((await as(ADMIN, 'GET', '/admin/map/orders')).json());
    expect(orders.items.length).toBeGreaterThanOrEqual(1);
  });

  it('hisobotlar: JSON (ekran), PDF, Excel — 7 tur', async () => {
    for (const kind of [
      'sales-daily',
      'sales-shops',
      'sales-products',
      'sales-regions',
      'agents',
      'couriers',
      'debts',
    ]) {
      const res = await as(ADMIN, 'GET', `/admin/reports/${kind}`);
      expect(res.statusCode, `${kind}: ${res.body}`).toBe(200);
      const v = reportViewSchema.parse(res.json());
      expect(v.columns.length).toBeGreaterThan(1);
    }
    const shops = reportViewSchema.parse(
      (await as(ADMIN, 'GET', '/admin/reports/sales-shops')).json(),
    );
    expect(shops.money).toContain(4);
    const pdf = await as(ADMIN, 'GET', '/admin/reports/sales-products?format=pdf');
    expect(pdf.headers['content-type']).toBe('application/pdf');
    const xlsx = await as(ADMIN, 'GET', '/admin/reports/debts?format=xlsx');
    expect(xlsx.rawPayload.subarray(0, 2).toString()).toBe('PK');
  });

  it('magazinlar: ro‘yxat, profil, admin tahriri (audit), so‘rovni tasdiqlash', async () => {
    const list = adminShopListSchema.parse((await as(MANAGER, 'GET', '/admin/shops')).json());
    expect(list.total).toBeGreaterThan(0);
    const detail = adminShopDetailSchema.parse(
      (await as(ADMIN, 'GET', `/admin/shops/${shopA}`)).json(),
    );
    expect(detail.stats.orders).toBeGreaterThanOrEqual(1);

    const patched = adminShopDetailSchema.parse(
      (
        await as(ADMIN, 'PATCH', `/admin/shops/${shopA}`, {
          status: 'BLOCKED',
          notes: 'MOCK izoh',
        })
      ).json(),
    );
    expect(patched.shop.status).toBe('BLOCKED');
    expect(patched.shop.tone).toBe('blocked');
    expect(patched.shop.notes).toBe('MOCK izoh');
    await as(ADMIN, 'PATCH', `/admin/shops/${shopA}`, { status: 'ACTIVE' });

    const audit = auditListSchema.parse(
      (await as(ADMIN, 'GET', '/admin/audit?entity=shop&limit=5')).json(),
    );
    expect(audit.items[0]?.action).toBe('shop.admin_update');
    expect(audit.items[0]?.entityId).toBe(shopA);
    expect(audit.entities).toContain('shop');

    // Agent 2 boshqa dilerning magazinini tahrirlaydi → so'rov → admin tasdiqlaydi.
    const req = shopPatchResponseSchema.parse(
      (await as(AGENT2, 'PATCH', `/shops/${shopA}`, { landmark: 'MOCK yangi mo‘ljal' })).json(),
    );
    expect(req.applied).toBe(false);
    const pending = shopRequestListSchema.parse(
      (await as(ADMIN, 'GET', '/admin/shops/requests')).json(),
    );
    const mine = pending.items.find((r) => r.id === req.requestId);
    expect(mine?.changes[0]?.to).toBe('MOCK yangi mo‘ljal');
    expect(
      (
        await as(OWNER, 'POST', `/admin/shops/requests/${req.requestId ?? ''}`, {
          decision: 'APPROVE',
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await as(ADMIN, 'POST', `/admin/shops/requests/${req.requestId ?? ''}`, {
          decision: 'APPROVE',
        })
      ).statusCode,
    ).toBe(204);
    expect(
      (
        await as(ADMIN, 'POST', `/admin/shops/requests/${req.requestId ?? ''}`, {
          decision: 'REJECT',
        })
      ).statusCode,
    ).toBe(409);
    const after = adminShopDetailSchema.parse(
      (await as(ADMIN, 'GET', `/admin/shops/${shopA}`)).json(),
    );
    expect(after.shop.landmark).toBe('MOCK yangi mo‘ljal');
  });

  it('dilerlar: bugungi va oylik savdo', async () => {
    const b = agentBoardSchema.parse((await as(ADMIN, 'GET', '/admin/agents')).json());
    const me = b.items.find((x) => x.id === agent1Id);
    expect(me?.todayOrders).toBe(1);
    expect(me?.monthAmount).toBeGreaterThanOrEqual(me?.todayAmount ?? 0);
  });

  it('B67: magazinni o‘chirish — faol buyurtma/qarz bo‘lsa 409, aks holda yumshoq o‘chadi', async () => {
    // shopA da faol buyurtma bor → o'chmaydi.
    expect((await as(ADMIN, 'DELETE', `/admin/shops/${shopA}`)).statusCode).toBe(409);
    const shops = shopListSchema.parse((await as(AGENT1, 'GET', '/shops?sort=name')).json());
    const target = shops.items.find((x) => x.id !== shopA);
    expect(target).toBeDefined();
    const id = target?.id ?? '';
    // Direktor va diler o'chira olmaydi.
    expect((await as(OWNER, 'DELETE', `/admin/shops/${id}`)).statusCode).toBe(403);
    expect((await as(AGENT1, 'DELETE', `/admin/shops/${id}`)).statusCode).toBe(403);
    // Qarzi bor → 409.
    await database.db.update(s.shops).set({ balance: -5000 }).where(eq(s.shops.publicId, id));
    expect((await as(ADMIN, 'DELETE', `/admin/shops/${id}`)).statusCode).toBe(409);
    await database.db.update(s.shops).set({ balance: 0 }).where(eq(s.shops.publicId, id));
    const res = await as(ADMIN, 'DELETE', `/admin/shops/${id}`);
    expect(res.statusCode, res.body).toBe(204);
    expect((await as(ADMIN, 'GET', `/admin/shops/${id}`)).statusCode).toBe(404);
    const after = shopListSchema.parse((await as(AGENT1, 'GET', '/shops?sort=name')).json());
    expect(after.items.some((x) => x.id === id)).toBe(false);
    const audit = auditListSchema.parse(
      (await as(ADMIN, 'GET', '/admin/audit?entity=shop&limit=5')).json(),
    );
    expect(audit.items[0]?.action).toBe('shop.admin_delete');
  });
});
