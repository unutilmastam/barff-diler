import {
  authTokenResponseSchema,
  importReportSchema,
  docManifestSchema,
  IMPORT_COLUMNS,
  mockPurgeResultSchema,
  mockSummarySchema,
  resetResultSchema,
  resetSummarySchema,
  type ImportKind,
} from '@barff/shared';
import bcrypt from 'bcryptjs';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { RowDataPacket } from 'mysql2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { loadEnv, uploadDir } from '../../config';
import { listBackups } from '../../db/backup';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_STAFF } from '../../db/seed-data';
import { renderXlsx } from '../../lib/xlsx';
import { readXlsx } from '../../lib/xlsx-read';
import { ulid } from '../../lib/ulid';
import { createResetKey } from './controls';

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const ADMIN = phone('admin');
const MANAGER = phone('manager');
const AGENT1 = phone('agent1');
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Foydalanuvchi to'ldirgan fayl: izoh satrlari + sarlavha + qatorlar (ustunlar tartibi boshqacha ham bo'lishi mumkin). */
function sheet(kind: ImportKind, rows: Record<string, string | number>[], order?: string[]) {
  const cols = IMPORT_COLUMNS[kind];
  const keys = order ?? cols.map((c) => c.key);
  return renderXlsx({
    name: 'x',
    preface: ['Izoh'],
    header: keys.map((k) => cols.find((c) => c.key === k)?.header ?? k),
    rows: rows.map((r) => keys.map((k) => r[k] ?? null)),
  });
}

const PRODUCT = {
  sku: 'BRF-OLMA-1L',
  nameUz: 'Olma sharbati 1 L',
  nameRu: 'Яблочный сок 1 л',
  category: 'Klassik',
  flavor: 'olma',
  volumeMl: 1000,
  measureUnit: 'ml',
  packSize: 12,
  price: '156 000',
  costPrice: 98000,
  active: 'ha',
};

describe.skipIf(!url)('Ishga tushirish: Excel import va MOCK tozalash (B20, MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  const backups = mkdtempSync(join(tmpdir(), 'barff-setup-'));
  const tokens = new Map<string, string>();

  const token = async (p: string) => {
    const cached = tokens.get(p);
    if (cached) return cached;
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone: p, password: DEFAULT_SEED_PASSWORD },
    });
    if (res.statusCode !== 200) throw new Error(`login ${p}: ${res.body}`);
    const t = authTokenResponseSchema.parse(res.json()).accessToken;
    tokens.set(p, t);
    return t;
  };
  const as = async (p: string, method: 'GET' | 'POST', path: string, payload?: unknown) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${await token(p)}` },
      ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
    });
  // B97: noldan boshlash — USB fleshkadagi kalit (SMY Control yaratadi).
  const usbKey = async () =>
    (await createResetKey(database.db, { userId: 1, ip: '127.0.0.1' })).content;
  const upload = async (kind: ImportKind, file: Buffer, dryRun: boolean) => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/import/${kind}?dryRun=${dryRun ? '1' : '0'}`,
      headers: { authorization: `Bearer ${await token(ADMIN)}`, 'content-type': XLSX },
      payload: file,
    });
    expect(res.statusCode, res.body).toBe(200);
    return importReportSchema.parse(res.json());
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', DATABASE_URL: url, BACKUP_DIR: backups }),
      database,
      logger: false,
    });
    await app.ready();
  });

  afterAll(async () => {
    await seed(database, { reset: true, log: () => undefined });
    await app.close();
  });

  it('namuna fayl: izohlar va sarlavha; faqat ADMIN', async () => {
    const res = await as(ADMIN, 'GET', '/admin/import/products/template.xlsx');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe(XLSX);
    const rows = readXlsx(res.rawPayload);
    const header = rows.find((r) => r[0] === 'Kod (SKU)');
    expect(header).toEqual(IMPORT_COLUMNS.products.map((c) => c.header));
    expect((await as(MANAGER, 'GET', '/admin/import/shops/template.xlsx')).statusCode).toBe(403);
    expect((await as(AGENT1, 'GET', '/admin/mock-data')).statusCode).toBe(403);
  });

  it('mahsulotlar: xatoli fayl — qator raqami bilan, bazaga hech narsa yozilmaydi', async () => {
    const bad = sheet('products', [
      PRODUCT,
      { ...PRODUCT, sku: 'X-2', flavor: 'banan', packSize: 0 },
      { ...PRODUCT, sku: 'X-3', nameRu: '' },
      PRODUCT,
    ]);
    const r = await upload('products', bad, false);
    expect(r.dryRun).toBe(true);
    expect(r.created).toBe(0);
    // Izoh (1), bo'sh (2), sarlavha (3) → ma'lumot 4-qatordan.
    expect(r.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 5, column: 'Ta’m' }),
        expect.objectContaining({ row: 5, column: 'Blokdagi dona' }),
        expect.objectContaining({
          row: 7,
          column: 'Kod (SKU)',
          message: expect.stringMatching(/takror/) as unknown,
        }),
        expect.objectContaining({ row: 6, column: 'Nomi (rus)', message: 'to‘ldirilmagan' }),
      ]),
    );
    const found = await database.db
      .select()
      .from(s.products)
      .where(eq(s.products.sku, 'BRF-OLMA-1L'));
    expect(found).toHaveLength(0);

    const noHeader = renderXlsx({ name: 'x', header: ['A', 'B'], rows: [['1', '2']] });
    const r2 = await upload('products', noHeader, true);
    expect(r2.errors[0]?.message).toMatch(/Sarlavha qatori topilmadi/);
  });

  it('mahsulotlar: tekshirish → yozish → qayta yuklash yangilaydi (SKU bo‘yicha)', async () => {
    const file = sheet(
      'products',
      [
        PRODUCT,
        {
          ...PRODUCT,
          sku: 'BRF-ANOR-1L',
          nameUz: 'Anor sharbati 1 L',
          flavor: 'granat',
          category: 'Yangi tur',
        },
      ],
      // Ustunlar tartibi boshqacha, ixtiyoriylari yo'q.
      ['nameUz', 'sku', 'nameRu', 'category', 'flavor', 'volumeMl', 'packSize', 'price'],
    );
    const dry = await upload('products', file, true);
    expect(dry).toMatchObject({ dryRun: true, total: 2, created: 2, updated: 0, errors: [] });
    expect(
      await database.db.select().from(s.products).where(eq(s.products.sku, 'BRF-OLMA-1L')),
    ).toHaveLength(0);

    const real = await upload('products', file, false);
    expect(real).toMatchObject({ dryRun: false, created: 2, updated: 0, errors: [] });
    const [olma] = await database.db
      .select()
      .from(s.products)
      .where(eq(s.products.sku, 'BRF-OLMA-1L'));
    expect(olma).toMatchObject({
      nameUzCyrl: 'Олма шарбати 1 Л',
      packSize: 12,
      isMock: false,
      imageUrl: 'products/olma.webp',
    });
    const [price] = await database.db
      .select()
      .from(s.priceListItems)
      .where(eq(s.priceListItems.productId, olma?.id ?? 0));
    expect(price?.packPrice).toBe(156_000);
    const [cat] = await database.db
      .select()
      .from(s.categories)
      .where(eq(s.categories.nameUz, 'Yangi tur'));
    expect(cat).toBeTruthy();

    const again = await upload(
      'products',
      sheet('products', [{ ...PRODUCT, price: 160000 }]),
      false,
    );
    expect(again).toMatchObject({ created: 0, updated: 1 });
    const [p2] = await database.db
      .select()
      .from(s.priceListItems)
      .where(eq(s.priceListItems.productId, olma?.id ?? 0));
    expect(p2?.packPrice).toBe(160_000);
  });

  it('magazinlar: viloyat, telefon, agent tekshiriladi; yoziladi va yangilanadi', async () => {
    const shop = {
      name: 'Baraka savdo',
      ownerFullName: 'Aliyev Vali',
      ownerPhone: '90 777 11 22',
      region: 'surxondaryo',
      district: 'Denov',
      addressText: 'Amir Temur ko‘chasi, 11-uy',
      lat: '38.2672',
      lng: '67.8981',
      creditLimit: '2 000 000',
      agentPhone: AGENT1,
    };
    const bad = await upload(
      'shops',
      sheet('shops', [
        { ...shop, region: 'Mars' },
        { ...shop, name: 'B2', lng: '' },
        { ...shop, name: 'B3', agentPhone: '+998911111111' },
      ]),
      true,
    );
    expect(bad.errors.map((e) => `${String(e.row)}:${e.column ?? ''}`)).toEqual([
      '4:Viloyat',
      '5:Kenglik (lat)',
      '6:Agent telefoni',
    ]);

    const ok = await upload('shops', sheet('shops', [shop]), false);
    expect(ok).toMatchObject({ created: 1, updated: 0, errors: [] });
    const [row] = await database.db.select().from(s.shops).where(eq(s.shops.name, 'Baraka savdo'));
    expect(row).toMatchObject({
      ownerPhone: '+998907771122',
      region: 'Surxondaryo',
      creditLimit: 2_000_000,
    });
    expect(row?.assignedAgentId).not.toBeNull();
    const upd = await upload('shops', sheet('shops', [{ ...shop, district: 'Sho‘rchi' }]), false);
    expect(upd).toMatchObject({ created: 0, updated: 1 });
  });

  it('MOCK tozalash: tasdiqsiz yo‘q; zaxira olinadi; haqiqiylar qoladi; FK yetim qator yo‘q', async () => {
    const before = mockSummarySchema.parse((await as(ADMIN, 'GET', '/admin/mock-data')).json());
    expect(before.mockShops).toBeGreaterThan(0);
    expect(before.mockUsers).toBeGreaterThan(0);
    expect(before.realProducts).toBe(2);
    expect(before.realShops).toBe(1);

    expect((await as(ADMIN, 'POST', '/admin/mock-data/purge', { confirm: 'ha' })).statusCode).toBe(
      400,
    );
    expect(
      (await as(MANAGER, 'POST', '/admin/mock-data/purge', { confirm: 'TOZALASH' })).statusCode,
    ).toBe(403);

    const res = await as(ADMIN, 'POST', '/admin/mock-data/purge', { confirm: 'TOZALASH' });
    expect(res.statusCode, res.body).toBe(200);
    const out = mockPurgeResultSchema.parse(res.json());
    expect(out.deleted.mockShops).toBe(before.mockShops);
    expect(listBackups(backups)).toHaveLength(1);

    const after = mockSummarySchema.parse((await as(ADMIN, 'GET', '/admin/mock-data')).json());
    expect(after).toMatchObject({
      orders: 0,
      payments: 0,
      mockShops: 0,
      mockProducts: 0,
      mockUsers: 0,
      realShops: 1,
      realProducts: 2,
    });
    // Admin o'zi qoladi va ishlay oladi.
    expect((await as(ADMIN, 'GET', '/admin/products')).statusCode).toBe(200);
    const live = await database.db
      .select({ id: s.users.id })
      .from(s.users)
      .where(and(isNull(s.users.deletedAt), eq(s.users.isActive, true)));
    expect(live).toHaveLength(1);
    const [shop] = await database.db.select().from(s.shops).where(eq(s.shops.name, 'Baraka savdo'));
    expect(shop?.assignedAgentId).toBeNull();

    // Har bir FK uchun yetim qator yo'q.
    const conn = await database.pool.getConnection();
    try {
      const [fks] = await conn.query<RowDataPacket[]>(
        `SELECT TABLE_NAME t, COLUMN_NAME c, REFERENCED_TABLE_NAME rt, REFERENCED_COLUMN_NAME rc
           FROM information_schema.KEY_COLUMN_USAGE
          WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL`,
      );
      expect(fks.length).toBeGreaterThan(20);
      for (const fk of fks) {
        const [[r]] = await conn.query<RowDataPacket[]>(
          'SELECT COUNT(*) n FROM ?? x LEFT JOIN ?? y ON x.?? = y.?? WHERE x.?? IS NOT NULL AND y.?? IS NULL',
          [fk.t, fk.rt, fk.c, fk.rc, fk.c, fk.rc],
        );
        expect(Number(r?.n), `${String(fk.t)}.${String(fk.c)}`).toBe(0);
      }
    } finally {
      conn.release();
    }
  });

  it('B65: to‘liq tozalash — faqat xodimlar va mahsulotlar qoladi; qoldiq 0; FK yetim yo‘q', async () => {
    await seed(database, { reset: true, log: () => undefined });
    tokens.clear();
    // B57 qarz muddati uzaytirilgan (magazinga bog'liq) — tozalashga to'sqinlik qilmasin.
    const [shop] = await database.db.select({ id: s.shops.id }).from(s.shops).limit(1);
    const [admin] = await database.db
      .select({ id: s.users.id })
      .from(s.users)
      .where(eq(s.users.role, 'ADMIN'))
      .limit(1);
    expect(shop && admin).toBeTruthy();
    await database.db.insert(s.debtEvents).values({
      shopId: shop?.id ?? 0,
      type: 'EXTEND',
      note: 'MOCK',
      createdBy: admin?.id ?? 0,
    });
    await database.db.update(s.stock).set({ onHand: 40 });

    const before = resetSummarySchema.parse((await as(ADMIN, 'GET', '/admin/data-reset')).json());
    expect(before.shops).toBeGreaterThan(0);
    expect((await as(ADMIN, 'POST', '/admin/data-reset', { confirm: 'ha' })).statusCode).toBe(400);
    expect((await as(MANAGER, 'POST', '/admin/data-reset', { confirm: 'NOLDAN' })).statusCode).toBe(
      403,
    );

    const res = await as(ADMIN, 'POST', '/admin/data-reset', {
      confirm: 'NOLDAN',
      usbKey: await usbKey(),
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(resetResultSchema.parse(res.json()).deleted.shops).toBe(before.shops);

    const after = resetSummarySchema.parse((await as(ADMIN, 'GET', '/admin/data-reset')).json());
    expect(after).toEqual({
      orders: 0,
      payments: 0,
      shops: 0,
      users: before.users,
      products: before.products,
      chat: 0,
      stock: 0,
    });
    const stock = await database.db.select().from(s.stock);
    expect(stock.every((r) => r.onHand === 0 && r.reserved === 0)).toBe(true);
    const accounts = await database.db.select().from(s.cashAccounts);
    expect(accounts.every((a) => a.balance === 0)).toBe(true);
    // Xodimlar kira oladi va ishlay oladi.
    expect((await as(MANAGER, 'GET', '/admin/products')).statusCode).toBe(200);
    expect((await as(AGENT1, 'GET', '/agent/home')).statusCode).toBe(200);

    const conn = await database.pool.getConnection();
    try {
      const [fks] = await conn.query<RowDataPacket[]>(
        `SELECT TABLE_NAME t, COLUMN_NAME c, REFERENCED_TABLE_NAME rt, REFERENCED_COLUMN_NAME rc
           FROM information_schema.KEY_COLUMN_USAGE
          WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL`,
      );
      for (const fk of fks) {
        const [[r]] = await conn.query<RowDataPacket[]>(
          'SELECT COUNT(*) n FROM ?? x LEFT JOIN ?? y ON x.?? = y.?? WHERE x.?? IS NOT NULL AND y.?? IS NULL',
          [fk.t, fk.rt, fk.c, fk.rc, fk.c, fk.rc],
        );
        expect(Number(r?.n), `${String(fk.t)}.${String(fk.c)}`).toBe(0);
      }
    } finally {
      conn.release();
    }
  });
  it('B92: tanlab tozalash — belgilanganlar qoladi, qolgani o‘chadi; FK yetim yo‘q', async () => {
    const orphans = async () => {
      const conn = await database.pool.getConnection();
      try {
        const [fks] = await conn.query<RowDataPacket[]>(
          `SELECT TABLE_NAME t, COLUMN_NAME c, REFERENCED_TABLE_NAME rt, REFERENCED_COLUMN_NAME rc
             FROM information_schema.KEY_COLUMN_USAGE
            WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL`,
        );
        for (const fk of fks) {
          const [[r]] = await conn.query<RowDataPacket[]>(
            'SELECT COUNT(*) n FROM ?? x LEFT JOIN ?? y ON x.?? = y.?? WHERE x.?? IS NOT NULL AND y.?? IS NULL',
            [fk.t, fk.rt, fk.c, fk.rc, fk.c, fk.rc],
          );
          expect(Number(r?.n), `${String(fk.t)}.${String(fk.c)}`).toBe(0);
        }
      } finally {
        conn.release();
      }
    };
    const liveUsers = () =>
      database.db.select({ role: s.users.role }).from(s.users).where(isNull(s.users.deletedAt));

    // 1) Mahsulot, qoldiq, magazin qoladi; xodimlar o'chadi (o'zi va SMY qoladi).
    await seed(database, { reset: true, log: () => undefined });
    tokens.clear();
    await database.db.update(s.stock).set({ onHand: 40 });
    // B93: ish izlari — yetkazish rasmi fayli, nakladnoy hisoblagichi, audit, magazin bloki.
    const uploads = uploadDir(loadEnv({ NODE_ENV: 'test', DATABASE_URL: url })).dir;
    const proof = join(uploads, 'proofs', 'B93-test.webp');
    mkdirSync(dirname(proof), { recursive: true });
    writeFileSync(proof, 'x');
    await database.db.insert(s.docCounters).values({ name: 'invoice', seq: 57 });
    await database.db.update(s.shops).set({ creditBlocked: true, balance: 123_000 });
    await as(ADMIN, 'GET', '/admin/data-reset');
    const before = resetSummarySchema.parse((await as(ADMIN, 'GET', '/admin/data-reset')).json());
    expect(before.stock).toBeGreaterThan(0);
    const res = await as(ADMIN, 'POST', '/admin/data-reset', {
      confirm: 'NOLDAN',
      usbKey: await usbKey(),
      keep: ['products', 'stock', 'shops'],
    });
    expect(res.statusCode, res.body).toBe(200);
    const r = resetResultSchema.parse(res.json());
    expect(r.keep).toEqual(['products', 'shops', 'stock']);
    expect(r.deleted.shops).toBe(0);
    expect(r.deleted.users).toBeGreaterThan(0);
    const after = resetSummarySchema.parse((await as(ADMIN, 'GET', '/admin/data-reset')).json());
    expect(after).toMatchObject({
      orders: 0,
      payments: 0,
      shops: before.shops,
      products: before.products,
      stock: before.stock,
      chat: 0,
    });
    const users = await liveUsers();
    expect(users.every((u) => u.role === 'ADMIN' || u.role === 'VENDOR')).toBe(true);
    expect(users.filter((u) => u.role === 'ADMIN')).toHaveLength(1);
    const shops = await database.db.select().from(s.shops);
    expect(shops.every((x) => x.balance === 0 && x.assignedAgentId === null)).toBe(true);
    const stock = await database.db.select().from(s.stock);
    expect(stock.every((x) => x.onHand === 40 && x.reserved === 0)).toBe(true);
    expect(shops.every((x) => !x.creditBlocked)).toBe(true);
    expect(existsSync(proof)).toBe(false);
    expect(await database.db.select().from(s.docCounters)).toHaveLength(0);
    const logs = await database.db.select({ action: s.auditLogs.action }).from(s.auditLogs);
    expect(logs.map((l) => l.action)).toEqual(['setup.full_reset']);
    // Qurilma arxivi uchun belgi: manifest bo'sh va `resetAt` bor.
    const manifest = docManifestSchema.parse(
      (await as(ADMIN, 'GET', '/documents/manifest')).json(),
    );
    expect(manifest.items).toHaveLength(0);
    expect(manifest.resetAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    await orphans();

    // 2) Hech narsa belgilanmagan — mahsulot, kategoriya, magazin, xodim o'chadi.
    await seed(database, { reset: true, log: () => undefined });
    tokens.clear();
    const res2 = await as(ADMIN, 'POST', '/admin/data-reset', {
      confirm: 'NOLDAN',
      usbKey: await usbKey(),
      keep: [],
    });
    expect(res2.statusCode, res2.body).toBe(200);
    const after2 = resetSummarySchema.parse((await as(ADMIN, 'GET', '/admin/data-reset')).json());
    expect(after2).toMatchObject({ orders: 0, shops: 0, products: 0, stock: 0, chat: 0 });
    expect(await database.db.select().from(s.categories)).toHaveLength(0);
    expect((await liveUsers()).every((u) => u.role === 'ADMIN' || u.role === 'VENDOR')).toBe(true);
    expect((await as(ADMIN, 'GET', '/admin/products')).statusCode).toBe(200);
    await orphans();
    expect(
      (
        await as(ADMIN, 'POST', '/admin/data-reset', {
          confirm: 'NOLDAN',
          usbKey: await usbKey(),
          keep: ['xyz'],
        })
      ).statusCode,
    ).toBe(400);
  });

  it('B97: SMY Control menyularni o‘chiradi; noldan boshlash faqat USB kalit bilan', async () => {
    const VENDOR = '+998917111911';
    const [had] = await database.db
      .select({ id: s.users.id })
      .from(s.users)
      .where(eq(s.users.phone, VENDOR));
    if (!had) {
      await database.db.insert(s.users).values({
        publicId: ulid(),
        phone: VENDOR,
        passwordHash: await bcrypt.hash(DEFAULT_SEED_PASSWORD, 4),
        fullName: 'MOCK SMY',
        role: 'VENDOR',
      });
    }
    const put = (body: unknown) =>
      app.inject({
        method: 'PUT',
        url: '/api/v1/vendor/setup-controls',
        headers: { authorization: `Bearer ${tokens.get(VENDOR) ?? ''}` },
        payload: body as Record<string, unknown>,
      });
    await token(VENDOR);
    // Admin SMY sozlamasini o'zgartira olmaydi.
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/v1/vendor/setup-controls',
          headers: { authorization: `Bearer ${await token(ADMIN)}` },
          payload: { mockPurge: false, fullReset: false },
        })
      ).statusCode,
    ).toBe(403);

    // Kalit hali yo'q — NOT_SET.
    await database.db.delete(s.settings).where(eq(s.settings.key, 'vendor.reset_key'));
    expect((await as(ADMIN, 'GET', '/admin/setup-controls')).json()).toEqual({
      mockPurge: true,
      fullReset: true,
      usbKey: false,
    });
    const notSet = await as(ADMIN, 'POST', '/admin/data-reset', { confirm: 'NOLDAN' });
    expect(notSet.statusCode).toBe(403);
    expect(notSet.json()).toMatchObject({ error: { details: { usbKey: 'NOT_SET' } } });

    // SMY yangi kalit yaratadi — fayl matni bir marta.
    const created = await as(VENDOR, 'POST', '/vendor/setup-controls/key');
    expect(created.statusCode, created.body).toBe(201);
    const file = created.json<{ content: string; fileName: string }>().content;
    expect(file.startsWith('BARFF-NOLDAN-KALIT v1')).toBe(true);
    expect((await as(ADMIN, 'GET', '/admin/setup-controls')).json()).toMatchObject({
      usbKey: true,
    });

    const missing = await as(ADMIN, 'POST', '/admin/data-reset', { confirm: 'NOLDAN' });
    expect(missing.json()).toMatchObject({ error: { details: { usbKey: 'MISSING' } } });
    const wrong = await as(ADMIN, 'POST', '/admin/data-reset', {
      confirm: 'NOLDAN',
      usbKey: file.replace(/key: (\S)/, (_m, c: string) => `key: ${c === 'A' ? 'B' : 'A'}`),
    });
    expect(wrong.statusCode).toBe(403);
    expect(wrong.json()).toMatchObject({ error: { details: { usbKey: 'INVALID' } } });
    const junk = await as(ADMIN, 'POST', '/admin/data-reset', {
      confirm: 'NOLDAN',
      usbKey: 'salom',
    });
    expect(junk.json()).toMatchObject({ error: { details: { usbKey: 'INVALID' } } });

    // To'g'ri kalit — ishlaydi; kalit tozalashdan keyin ham saqlanadi.
    const ok = await as(ADMIN, 'POST', '/admin/data-reset', { confirm: 'NOLDAN', usbKey: file });
    expect(ok.statusCode, ok.body).toBe(200);
    expect((await as(ADMIN, 'GET', '/admin/setup-controls')).json()).toMatchObject({
      usbKey: true,
    });

    // Yangi kalit — eskisi bekor.
    await as(VENDOR, 'POST', '/vendor/setup-controls/key');
    const old = await as(ADMIN, 'POST', '/admin/data-reset', { confirm: 'NOLDAN', usbKey: file });
    expect(old.json()).toMatchObject({ error: { details: { usbKey: 'INVALID' } } });

    // Menyular o'chirilsa — server ham rad etadi.
    const saved = await put({ mockPurge: false, fullReset: false });
    expect(saved.statusCode, saved.body).toBe(200);
    expect((await as(ADMIN, 'GET', '/admin/setup-controls')).json()).toMatchObject({
      mockPurge: false,
      fullReset: false,
    });
    const purge = await as(ADMIN, 'POST', '/admin/mock-data/purge', { confirm: 'TOZALASH' });
    expect(purge.statusCode).toBe(403);
    expect(purge.json()).toMatchObject({ error: { details: { disabled: 'mockPurge' } } });
    const reset = await as(ADMIN, 'POST', '/admin/data-reset', {
      confirm: 'NOLDAN',
      usbKey: await usbKey(),
    });
    expect(reset.json()).toMatchObject({ error: { details: { disabled: 'fullReset' } } });
    expect((await put({ mockPurge: true, fullReset: true })).statusCode).toBe(200);
  });
});
