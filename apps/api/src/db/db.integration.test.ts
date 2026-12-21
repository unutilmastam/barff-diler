import { assertTransition, transitionSteps } from '@barff/shared';
import bcrypt from 'bcryptjs';
import { and, asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app';
import { loadEnv } from '../config';
import { ulid } from '../lib/ulid';
import { createDatabase, type Database } from './client';
import { runMigrations } from './migrate';
import * as s from './schema';
import { DEFAULT_SEED_PASSWORD, seed } from './seed';

/**
 * Haqiqiy MySQL 8 bilan integratsiya testi. Faqat TEST_DATABASE_URL berilganda ishlaydi
 * (CI: docker-compose.yml → barff_diler_test). Lokal bazasiz — o'tkazib yuboriladi.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('MySQL: migratsiya + MOCK seed', () => {
  let database: Database;
  const log = () => undefined;

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, log);
    await seed(database, { reset: true, log });
  });

  afterAll(async () => {
    await database.close();
  });

  it('barcha 60 jadval (B98: passkeys; B77: doc_counters; B64: xodim naqdi topshirish va xodim qarzlari; B61: parolni tiklash havolalari; B57: qarz muddati o‘zgarishlari; B54: chat xabarlari, o‘qilganlik; B52: kamomad xabarlari; B27: Telegram rol kalitlari, kalit seanslari, shaxsiy marshrutlar; B25: staff_devices; B17: kassalar, harakatlar, xarajatlar, taqsimlash, Z-hisobot; B16: bildirishnoma belgilari, Telegram 6 jadval; v2: shops, dealer* yo‘q; B07: obuna; B09: geo, so‘rovlar; B10: cheklar, faoliyat, hisoblagich; B14: courier_live; B15: positions, tracking_alerts, order_tracking) + migratsiya jurnali, utf8mb4_unicode_ci', async () => {
    const [rows] = await database.pool.query(
      `SELECT TABLE_NAME AS name, TABLE_COLLATION AS coll FROM information_schema.tables
       WHERE table_schema = DATABASE()`,
    );
    const tables = rows as { name: string; coll: string }[];
    expect(tables.filter((t) => t.name !== '__drizzle_migrations')).toHaveLength(60);
    const names = tables.map((t) => t.name);
    expect(names).toContain('shops');
    expect(names.filter((n) => n.startsWith('dealer'))).toEqual([]);
    for (const t of tables.filter((x) => x.name !== '__drizzle_migrations')) {
      expect(t.coll, t.name).toBe('utf8mb4_unicode_ci');
    }
  });

  it('migratsiya qayta ishga tushsa — xatosiz (idempotent)', async () => {
    await expect(runMigrations(database, log)).resolves.toBeUndefined();
  });

  it('seed: rollar, magazinlar, mahsulotlar, narxlar, qoldiq, v2 sozlamalari', async () => {
    const roles = await database.db
      .select({ role: s.users.role, n: sql`count(*)`.mapWith(Number) })
      .from(s.users)
      .groupBy(s.users.role);
    const byRole = Object.fromEntries(roles.map((r) => [r.role, r.n]));
    // v2: VENDOR seed qilinmaydi (faqat CLI)
    expect(byRole).toEqual({
      ADMIN: 1,
      MANAGER: 1,
      WAREHOUSE: 1,
      COURIER: 2,
      ACCOUNTANT: 1,
      OWNER: 1,
      AGENT: 2,
    });

    const shops = await database.db.select().from(s.shops);
    expect(shops).toHaveLength(5);
    expect(shops.every((d) => d.name.startsWith('MOCK') && d.region === 'Surxondaryo')).toBe(true);
    expect(new Set(shops.map((d) => d.district))).toEqual(new Set(['Denov', 'Termiz']));
    // Koordinatalar Denov (~38.27, 67.90) va Termiz (~37.22, 67.28) atrofida
    for (const shop of shops) {
      const [lat, lng] = shop.district === 'Denov' ? [38.27, 67.9] : [37.22, 67.28];
      expect(Math.abs((shop.lat ?? 0) - lat)).toBeLessThan(0.05);
      expect(Math.abs((shop.lng ?? 0) - lng)).toBeLessThan(0.05);
      expect(shop.createdBy).not.toBeNull();
    }

    const settings = await database.db.select().from(s.settings);
    const byKey = Object.fromEntries(settings.map((x) => [x.key, x.value]));
    expect(byKey).toMatchObject({
      require_admin_confirmation: false,
      agent_can_see_all_shops: true,
      order_far_from_shop_m: 300,
    });

    const products = await database.db.select().from(s.products).orderBy(asc(s.products.sort));
    expect(products.map((p) => p.flavor)).toEqual([
      'granat',
      'apelsin',
      'olcha',
      'shaftoli',
      'olma',
      'multifrukt',
    ]);
    expect(products.every((p) => p.isMock)).toBe(true);
    expect(products.some((p) => p.slug.includes('qulupnay'))).toBe(false);
    expect(products[0]?.nameUzCyrl).toMatch(/^Анор/); // utf8mb4 kirill

    const items = await database.db.select().from(s.priceListItems);
    expect(items).toHaveLength(12);
    expect(items.every((i) => Number.isInteger(i.packPrice) && i.packPrice > 0)).toBe(true);

    const stock = await database.db.select().from(s.stock);
    expect(stock).toHaveLength(6);
  });

  it('seed parol xeshi bcryptjs bilan tekshiriladi', async () => {
    const [admin] = await database.db.select().from(s.users).where(eq(s.users.role, 'ADMIN'));
    expect(admin).toBeDefined();
    expect(await bcrypt.compare(DEFAULT_SEED_PASSWORD, admin?.passwordHash ?? '')).toBe(true);
  });

  it("seed ikkinchi marta — o'tkazib yuboriladi", async () => {
    const res = await seed(database, { log });
    expect(res.skipped).toBe(true);
  });

  it('v2 buyurtma: diler magazindan oladi → ombor admin kutmasdan yig‘adi (auto CONFIRMED), vaqt UTC', async () => {
    const db = database.db;
    const [shop] = await db.select().from(s.shops).limit(1);
    const [agent] = await db.select().from(s.users).where(eq(s.users.role, 'AGENT'));
    const [warehouse] = await db.select().from(s.users).where(eq(s.users.role, 'WAREHOUSE'));
    if (!shop || !agent || !warehouse) throw new Error('seed topilmadi');

    const before = Date.now();
    const [res] = await db.insert(s.orders).values({
      publicId: ulid(),
      number: 'TEST-000001',
      shopId: shop.id,
      agentId: agent.id,
      source: 'AGENT',
      createdBy: agent.id,
      createdLat: shop.lat,
      createdLng: shop.lng,
      createdDistanceM: 12,
      receiptCode: 'ABCDEFGH12',
      addressSnapshot: {
        label: shop.name,
        addressText: shop.addressText,
        landmark: shop.landmark,
        lat: shop.lat ?? 0,
        lng: shop.lng ?? 0,
        contactName: shop.ownerFullName,
        contactPhone: shop.ownerPhone,
      },
      deliveryDate: '2026-12-10',
      deliverySlot: '09:00-12:00',
      paymentMethod: 'CASH',
      subtotal: 1_250_000,
      total: 1_250_000,
    });
    const orderId = res.insertId;
    await db.insert(s.orderEvents).values({
      orderId,
      fromStatus: null,
      toStatus: 'NEW',
      actorId: agent.id,
      actorRole: 'AGENT',
    });

    // Holat o'zgarishi faqat order-machine orqali (CLAUDE.md §5): NEW → PICKING = 2 hodisa.
    assertTransition('NEW', 'PICKING', 'WAREHOUSE');
    const steps = transitionSteps('NEW', 'PICKING');
    await db.transaction(async (tx) => {
      const [upd] = await tx
        .update(s.orders)
        .set({
          status: 'PICKING',
          confirmedAt: new Date(),
          version: sql`${s.orders.version} + 1`,
        })
        .where(and(eq(s.orders.id, orderId), eq(s.orders.version, 1)));
      expect(upd.affectedRows).toBe(1);
      await tx.insert(s.orderEvents).values(
        steps.map((step) => ({
          orderId,
          fromStatus: step.from,
          toStatus: step.to,
          actorId: warehouse.id,
          actorRole: 'WAREHOUSE' as const,
          meta: step.auto ? { auto: true } : null,
        })),
      );
    });

    const [order] = await db.select().from(s.orders).where(eq(s.orders.id, orderId));
    expect(order).toMatchObject({
      status: 'PICKING',
      version: 2,
      total: 1_250_000,
      deliveryDate: '2026-12-10',
      shopId: shop.id,
      agentId: agent.id,
      addressId: null,
    });
    // Bazada UTC: yozilgan vaqt hozirgi vaqtdan (soat mintaqasi siljishisiz) uzoq emas.
    const createdMs = order?.createdAt.getTime() ?? 0;
    expect(Math.abs(createdMs - before)).toBeLessThan(60_000);

    const events = await db
      .select()
      .from(s.orderEvents)
      .where(eq(s.orderEvents.orderId, orderId))
      .orderBy(asc(s.orderEvents.id));
    expect(events.map((e) => `${e.fromStatus ?? '-'}>${e.toStatus}`)).toEqual([
      '->NEW',
      'NEW>CONFIRMED',
      'CONFIRMED>PICKING',
    ]);
    expect(events[1]?.meta).toEqual({ auto: true });
    expect(events[1]?.actorRole).toBe('WAREHOUSE');
  });

  it('GET /api/v1/health — db: ok', async () => {
    const app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test' }),
      database: createDatabase(url ?? ''),
    });
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.json()).toMatchObject({ status: 'ok', db: 'ok' });
    await app.close();
  });

  it('GET /api/v1/health — baza ishlamasa 503 degraded', async () => {
    const dead = createDatabase('mysql://x:y@127.0.0.1:1/none');
    const app = await buildApp({ env: loadEnv({ NODE_ENV: 'test' }), database: dead });
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ status: 'degraded', db: 'down' });
    await app.close();
  });
});
