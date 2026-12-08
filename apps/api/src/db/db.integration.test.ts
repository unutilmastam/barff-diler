import { assertTransition } from '@barff/shared';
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

  it('barcha 22 jadval + migratsiya jurnali, utf8mb4_unicode_ci', async () => {
    const [rows] = await database.pool.query(
      `SELECT TABLE_NAME AS name, TABLE_COLLATION AS coll FROM information_schema.tables
       WHERE table_schema = DATABASE()`,
    );
    const tables = rows as { name: string; coll: string }[];
    expect(tables.filter((t) => t.name !== '__drizzle_migrations')).toHaveLength(22);
    for (const t of tables.filter((x) => x.name !== '__drizzle_migrations')) {
      expect(t.coll, t.name).toBe('utf8mb4_unicode_ci');
    }
  });

  it('migratsiya qayta ishga tushsa — xatosiz (idempotent)', async () => {
    await expect(runMigrations(database, log)).resolves.toBeUndefined();
  });

  it('seed: rollar, dilerlar, mahsulotlar, narxlar, qoldiq', async () => {
    const roles = await database.db
      .select({ role: s.users.role, n: sql`count(*)`.mapWith(Number) })
      .from(s.users)
      .groupBy(s.users.role);
    const byRole = Object.fromEntries(roles.map((r) => [r.role, r.n]));
    expect(byRole).toEqual({ ADMIN: 1, MANAGER: 1, WAREHOUSE: 1, COURIER: 2, DEALER: 3 });

    const dealers = await database.db.select().from(s.dealers);
    expect(dealers).toHaveLength(3);
    expect(
      dealers.every((d) => d.companyName.startsWith('MOCK') && d.region === 'Surxondaryo'),
    ).toBe(true);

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

  it('buyurtma + order_events (holat mashinasi orqali), vaqt UTC', async () => {
    const db = database.db;
    const [dealer] = await db.select().from(s.dealers).limit(1);
    const [address] = await db
      .select()
      .from(s.addresses)
      .where(eq(s.addresses.dealerId, dealer?.id ?? 0));
    const [member] = await db
      .select()
      .from(s.dealerMembers)
      .where(eq(s.dealerMembers.dealerId, dealer?.id ?? 0));
    const [manager] = await db.select().from(s.users).where(eq(s.users.role, 'MANAGER'));
    if (!dealer || !address || !member || !manager) throw new Error('seed topilmadi');

    const before = Date.now();
    const [res] = await db.insert(s.orders).values({
      publicId: ulid(),
      number: 'TEST-000001',
      dealerId: dealer.id,
      createdBy: member.userId,
      addressId: address.id,
      addressSnapshot: {
        label: address.label,
        addressText: address.addressText,
        landmark: address.landmark,
        lat: address.lat,
        lng: address.lng,
        contactName: address.contactName,
        contactPhone: address.contactPhone,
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
      actorId: member.userId,
      actorRole: 'DEALER',
    });

    // Holat o'zgarishi faqat order-machine orqali (CLAUDE.md §5).
    assertTransition('NEW', 'CONFIRMED', 'MANAGER');
    await db.transaction(async (tx) => {
      const [upd] = await tx
        .update(s.orders)
        .set({
          status: 'CONFIRMED',
          confirmedAt: new Date(),
          version: sql`${s.orders.version} + 1`,
        })
        .where(and(eq(s.orders.id, orderId), eq(s.orders.version, 1)));
      expect(upd.affectedRows).toBe(1);
      await tx.insert(s.orderEvents).values({
        orderId,
        fromStatus: 'NEW',
        toStatus: 'CONFIRMED',
        actorId: manager.id,
        actorRole: 'MANAGER',
      });
    });

    const [order] = await db.select().from(s.orders).where(eq(s.orders.id, orderId));
    expect(order?.status).toBe('CONFIRMED');
    expect(order?.version).toBe(2);
    expect(order?.total).toBe(1_250_000);
    expect(order?.deliveryDate).toBe('2026-12-10');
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
    ]);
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
