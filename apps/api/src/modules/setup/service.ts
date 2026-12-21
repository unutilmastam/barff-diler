/**
 * Ishga tushirish (B20): Excel'dan mahsulot/magazin yuklash va sinov ma'lumotlarini tozalash.
 * Import — hammasi yoki hech narsa: bitta qatorda xato bo'lsa bazaga hech narsa yozilmaydi.
 */
import {
  RESET_MARKER_KEY,
  IMPORT_COLUMNS,
  latinToCyrillic,
  productImportRowSchema,
  shopImportRowSchema,
  type ImportColumn,
  type ImportError,
  type ImportKind,
  type ImportReport,
  type MockPurgeResult,
  type MockSummary,
  type ProductImportRow,
  RESET_KEEP_DEFAULT,
  RESET_KEEP_KEYS,
  type ResetKeepKey,
  type ResetResult,
  type ResetSummary,
  type ShopImportRow,
} from '@barff/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { RowDataPacket } from 'mysql2';
import { rm } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import type { z } from 'zod';
import type { Database, Db, DbExecutor } from '../../db/client';
import { backupDatabase } from '../../db/backup';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { ulid } from '../../lib/ulid';
import { renderXlsx } from '../../lib/xlsx';
import { readXlsx, XlsxReadError, XLSX_MAX_ROWS } from '../../lib/xlsx-read';
import type { AuthContext } from '../../plugins/auth';

/* ------------------------------------------------------------------ namuna fayl */

const TITLES: Record<ImportKind, string> = {
  products: 'Mahsulotlar',
  shops: 'Magazinlar',
};

export function importTemplate(kind: ImportKind): Buffer {
  const cols = IMPORT_COLUMNS[kind];
  return renderXlsx({
    name: TITLES[kind],
    preface: [
      `BARFF Diler — ${TITLES[kind]} yuklash namunasi. Ma'lumotni sarlavhadan keyingi qatorlarga yozing.`,
      '* — majburiy ustun. Sarlavhalarni o‘zgartirmang. Ustunlar:',
      ...cols.map((c) => `${c.required ? '* ' : '  '}${c.header}${c.hint ? ` — ${c.hint}` : ''}`),
    ],
    header: cols.map((c) => c.header),
    rows: [],
    widths: cols.map((c) => Math.max(14, c.header.length + 4)),
  });
}

/* ------------------------------------------------------------------ o'qish */

const norm = (v: string) =>
  v
    .toLowerCase()
    .replace(/[‘’ʻʼ`'*]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

interface ParsedRow<T> {
  row: number;
  data: T;
}

function parseSheet<S extends z.ZodType>(
  buf: Buffer,
  cols: readonly ImportColumn[],
  schema: S,
  errors: ImportError[],
): { rows: ParsedRow<z.output<S>>[]; total: number } {
  let sheet: string[][];
  try {
    sheet = readXlsx(buf);
  } catch (e) {
    if (e instanceof XlsxReadError) throw AppError.badRequest(e.message);
    throw e;
  }
  // Sarlavha qatori: majburiy ustunlarning hammasi bor birinchi qator (izoh qatorlaridan keyin).
  const required = cols.filter((c) => c.required).map((c) => norm(c.header));
  const headerIdx = sheet.findIndex((r) => {
    const set = new Set(r.map(norm));
    return required.every((h) => set.has(h));
  });
  if (headerIdx < 0) {
    const missing = cols.filter((c) => c.required).map((c) => c.header);
    errors.push({
      row: 1,
      column: null,
      message: `Sarlavha qatori topilmadi. Kerakli ustunlar: ${missing.join(', ')}. Namuna faylni yuklab oling.`,
    });
    return { rows: [], total: 0 };
  }
  const header = (sheet[headerIdx] ?? []).map(norm);
  const index = new Map(cols.map((c) => [c.key, header.indexOf(norm(c.header))]));
  const headerOf = new Map(cols.map((c) => [c.key, c.header]));

  const rows: ParsedRow<z.output<S>>[] = [];
  let total = 0;
  for (let i = headerIdx + 1; i < sheet.length; i++) {
    const raw = sheet[i] ?? [];
    if (raw.every((v) => v === '')) continue;
    total += 1;
    if (total > XLSX_MAX_ROWS) {
      errors.push({
        row: i + 1,
        column: null,
        message: `Bir faylda ≤ ${String(XLSX_MAX_ROWS)} qator`,
      });
      break;
    }
    const obj: Record<string, string> = {};
    for (const c of cols) {
      const j = index.get(c.key) ?? -1;
      obj[c.key] = j >= 0 ? (raw[j] ?? '') : '';
    }
    const parsed = schema.safeParse(obj);
    if (parsed.success) rows.push({ row: i + 1, data: parsed.data });
    else {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '');
        const empty = obj[key] === '';
        errors.push({
          row: i + 1,
          column: headerOf.get(key) ?? null,
          message: empty ? 'to‘ldirilmagan' : issue.message,
        });
      }
    }
  }
  return { rows, total };
}

async function defaultPriceList(db: DbExecutor): Promise<number> {
  const [pl] = await db
    .select({ id: s.priceLists.id })
    .from(s.priceLists)
    .where(eq(s.priceLists.isDefault, true))
    .limit(1);
  if (!pl) throw AppError.conflict('Asosiy narx turi yo‘q — Narxlar bo‘limida belgilang');
  return pl.id;
}

const slugify = (v: string) =>
  v
    .toLowerCase()
    .replace(/[‘’ʻʼ`']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || 'x';

async function audit(
  db: DbExecutor,
  auth: AuthContext,
  ip: string,
  action: string,
  after: unknown,
) {
  await db.insert(s.auditLogs).values({
    userId: auth.userId,
    action,
    entity: 'setup',
    entityId: action,
    before: null,
    after,
    ip: ip.slice(0, 45),
  });
}

/* ------------------------------------------------------------------ mahsulotlar */

async function importProducts(
  db: Db,
  auth: AuthContext,
  ip: string,
  rows: ParsedRow<ProductImportRow>[],
  errors: ImportError[],
  dryRun: boolean,
): Promise<{ created: number; updated: number }> {
  const seen = new Map<string, number>();
  for (const r of rows) {
    const k = r.data.sku.toLowerCase();
    const first = seen.get(k);
    if (first !== undefined) {
      errors.push({
        row: r.row,
        column: 'Kod (SKU)',
        message: `takrorlangan (${String(first)}-qatorda ham)`,
      });
    } else seen.set(k, r.row);
  }
  const existing = await db
    .select({ id: s.products.id, sku: s.products.sku })
    .from(s.products)
    .where(isNull(s.products.deletedAt));
  const bySku = new Map(
    existing.filter((p) => p.sku).map((p) => [String(p.sku).toLowerCase(), p.id]),
  );
  const updated = rows.filter((r) => bySku.has(r.data.sku.toLowerCase())).length;
  const created = rows.length - updated;
  if (dryRun || errors.length > 0) return { created, updated };

  await db.transaction(async (tx) => {
    const priceListId = await defaultPriceList(tx);
    const cats = await tx.select().from(s.categories);
    const catByName = new Map(cats.map((c) => [norm(c.nameUz), c.id]));
    const slugs = new Set(cats.map((c) => c.slug));
    const productSlugs = new Set(
      (await tx.select({ slug: s.products.slug }).from(s.products)).map((p) => p.slug),
    );
    const unique = (base: string, used: Set<string>) => {
      let slug = base;
      for (let n = 2; used.has(slug); n++) slug = `${base}-${String(n)}`;
      used.add(slug);
      return slug;
    };
    for (const { data: d } of rows) {
      let categoryId = catByName.get(norm(d.category));
      if (categoryId === undefined) {
        const [res] = await tx.insert(s.categories).values({
          slug: unique(slugify(d.category), slugs),
          nameUz: d.category,
          nameRu: d.category,
          sort: cats.length + catByName.size,
        });
        categoryId = res.insertId;
        catByName.set(norm(d.category), categoryId);
      }
      const fields = {
        categoryId,
        nameUz: d.nameUz,
        nameRu: d.nameRu,
        nameUzCyrl: d.nameUzCyrl || latinToCyrillic(d.nameUz),
        flavor: d.flavor,
        volumeMl: d.volumeMl,
        packSize: d.packSize,
        costPrice: d.costPrice,
        barcode: d.barcode || null,
        isActive: d.active,
      };
      let productId = bySku.get(d.sku.toLowerCase());
      if (productId !== undefined) {
        await tx.update(s.products).set(fields).where(eq(s.products.id, productId));
      } else {
        const [res] = await tx.insert(s.products).values({
          ...fields,
          publicId: ulid(),
          slug: unique(slugify(d.sku), productSlugs),
          sku: d.sku,
          // Haqiqiy rasm keyin Mahsulotlar bo'limida yuklanadi; hozircha ta'm bo'yicha maket.
          imageUrl: `products/${d.flavor}.webp`,
          isMock: false,
        });
        productId = res.insertId;
        await tx.insert(s.stock).values({ productId, onHand: 0, reserved: 0 });
      }
      await tx
        .insert(s.priceListItems)
        .values({ priceListId, productId, packPrice: d.price })
        .onDuplicateKeyUpdate({ set: { packPrice: d.price } });
    }
    await audit(tx, auth, ip, 'import.products', { created, updated });
  });
  return { created, updated };
}

/* ------------------------------------------------------------------ magazinlar */

async function importShops(
  db: Db,
  auth: AuthContext,
  ip: string,
  rows: ParsedRow<ShopImportRow>[],
  errors: ImportError[],
  dryRun: boolean,
): Promise<{ created: number; updated: number }> {
  const agents = await db
    .select({ id: s.users.id, phone: s.users.phone })
    .from(s.users)
    .where(and(eq(s.users.role, 'AGENT'), eq(s.users.isActive, true), isNull(s.users.deletedAt)));
  const agentByPhone = new Map(agents.map((a) => [a.phone, a.id]));
  for (const r of rows) {
    if (r.data.agentPhone && !agentByPhone.has(r.data.agentPhone)) {
      errors.push({ row: r.row, column: 'Agent telefoni', message: 'bunday faol agent yo‘q' });
    }
  }
  const key = (phone: string, name: string) => `${phone}|${norm(name)}`;
  const seen = new Map<string, number>();
  for (const r of rows) {
    const k = key(r.data.ownerPhone, r.data.name);
    const first = seen.get(k);
    if (first !== undefined) {
      errors.push({
        row: r.row,
        column: 'Magazin nomi',
        message: `takrorlangan (${String(first)}-qatorda ham)`,
      });
    } else seen.set(k, r.row);
  }
  const existing = await db
    .select({ id: s.shops.id, name: s.shops.name, phone: s.shops.ownerPhone })
    .from(s.shops)
    .where(isNull(s.shops.deletedAt));
  const byKey = new Map(existing.map((x) => [key(x.phone, x.name), x.id]));
  const updated = rows.filter((r) => byKey.has(key(r.data.ownerPhone, r.data.name))).length;
  const created = rows.length - updated;
  if (dryRun || errors.length > 0) return { created, updated };

  await db.transaction(async (tx) => {
    const priceListId = await defaultPriceList(tx);
    for (const { data: d } of rows) {
      const fields = {
        name: d.name,
        ownerFullName: d.ownerFullName,
        ownerPhone: d.ownerPhone,
        extraPhone: d.extraPhone,
        region: d.region,
        district: d.district,
        addressText: d.addressText,
        landmark: d.landmark || null,
        lat: d.lat,
        lng: d.lng,
        geoPrecision: d.lat === null ? null : ('other' as const),
        inn: d.inn || null,
        creditLimit: d.creditLimit ?? 0,
        assignedAgentId: d.agentPhone ? (agentByPhone.get(d.agentPhone) ?? null) : null,
      };
      const id = byKey.get(key(d.ownerPhone, d.name));
      if (id !== undefined) await tx.update(s.shops).set(fields).where(eq(s.shops.id, id));
      else {
        await tx.insert(s.shops).values({
          ...fields,
          publicId: ulid(),
          priceListId,
          createdBy: auth.userId,
        });
      }
    }
    await audit(tx, auth, ip, 'import.shops', { created, updated });
  });
  return { created, updated };
}

export async function runImport(
  db: Db,
  auth: AuthContext,
  ip: string,
  kind: ImportKind,
  file: Buffer,
  dryRun: boolean,
): Promise<ImportReport> {
  const errors: ImportError[] = [];
  let result: { created: number; updated: number };
  let total: number;
  if (kind === 'products') {
    const p = parseSheet(file, IMPORT_COLUMNS.products, productImportRowSchema, errors);
    total = p.total;
    result = await importProducts(db, auth, ip, p.rows, errors, dryRun);
  } else {
    const p = parseSheet(file, IMPORT_COLUMNS.shops, shopImportRowSchema, errors);
    total = p.total;
    result = await importShops(db, auth, ip, p.rows, errors, dryRun);
  }
  if (total === 0 && errors.length === 0) {
    errors.push({ row: 1, column: null, message: 'Faylda ma’lumot qatori yo‘q' });
  }
  errors.sort((a, b) => a.row - b.row);
  const ok = errors.length === 0;
  return {
    kind,
    dryRun: dryRun || !ok,
    total,
    created: ok ? result.created : 0,
    updated: ok ? result.updated : 0,
    errors: errors.slice(0, 200),
  };
}

/* ------------------------------------------------------------------ sinov ma'lumotlari */

/** To'liq o'chiriladigan sinov tarixi (buyurtma, to'lov, kassa, kuzatuv, bildirishnoma). */
const HISTORY_TABLES = [
  'debt_events',
  'shortage_reports',
  'staff_debts',
  'staff_handovers',
  'payment_allocations',
  'cash_movements',
  'cash_closings',
  'expenses',
  'notification_marks',
  'notifications',
  'positions',
  'tracking_alerts',
  'order_tracking',
  'receipts',
  'activity_log',
  'order_counters',
  'ledger_entries',
  'stock_movements',
  'order_files',
  'order_events',
  'order_items',
  'orders',
  'delivery_trips',
  'courier_live',
  'shop_change_requests',
  'telegram_outbox',
  'telegram_actions',
] as const;

/** B65: to'liq tozalashda qo'shimcha — ichki chat. */
const RESET_EXTRA_TABLES = ['chat_reads', 'chat_messages'] as const;

/** B93: ish izlari — hujjat raqamlari, kirish urinishlari, parol tiklash, "Faoliyat" jurnali. */
const RESET_TRACE_TABLES = [
  'doc_counters',
  'auth_throttle',
  'password_resets',
  'audit_logs',
] as const;

/** B93: faqat buyurtma/xarajat ishiga tegishli fayl papkalari (UPLOAD_DIR ichida). */
const RESET_WORK_FOLDERS = ['packed', 'proofs', 'signatures', 'expenses'] as const;
/** Yuklangan fayl kaliti: `<papka>/<ULID>.<ext>` (seed MOCK rasmlari — `mock-…`, tegilmaydi). */
const UPLOAD_KEY_RE =
  /^(?:\/api\/v1\/files\/)?(shops|products|avatars)\/[0-9A-HJKMNP-TV-Z]{26}\.(webp|png|jpg)$/;

const MOCK_SHOP = sql`${s.shops.name} LIKE '%MOCK%'`;
const MOCK_PRODUCT = sql`(${s.products.isMock} = 1 OR ${s.products.nameUz} LIKE '%MOCK%')`;
const mockUser = (selfId: number) =>
  sql`${s.users.fullName} LIKE 'MOCK%' AND ${s.users.id} <> ${selfId} AND ${s.users.deletedAt} IS NULL`;

async function count(db: DbExecutor, table: string, where = sql`1 = 1`): Promise<number> {
  const [rows] = (await db.execute(
    sql`SELECT COUNT(*) AS n FROM ${sql.identifier(table)} WHERE ${where}`,
  )) as unknown as [RowDataPacket[]];
  return Number(rows[0]?.n ?? 0);
}

export async function mockSummary(db: DbExecutor, selfId: number): Promise<MockSummary> {
  const live = sql`deleted_at IS NULL`;
  return {
    orders: await count(db, 'orders'),
    payments: await count(db, 'ledger_entries', sql`type LIKE 'PAYMENT_%'`),
    mockShops: await count(db, 'shops', sql`${live} AND ${MOCK_SHOP}`),
    mockProducts: await count(db, 'products', sql`${live} AND ${MOCK_PRODUCT}`),
    mockUsers: await count(db, 'users', mockUser(selfId)),
    realShops: await count(db, 'shops', sql`${live} AND NOT ${MOCK_SHOP}`),
    realProducts: await count(db, 'products', sql`${live} AND NOT ${MOCK_PRODUCT}`),
  };
}

/**
 * Sinov ma'lumotlarini tozalash (ishga tushirishdan oldin, faqat ADMIN): avval zaxira olinadi;
 * keyin buyurtma/to'lov/kassa tarixi, nomida MOCK bo'lgan magazin/mahsulot/xodimlar o'chadi,
 * qoldiq va balanslar nolga tushadi. Sozlamalar, obuna, haqiqiy xodim/magazin/mahsulot qoladi.
 */
export async function purgeMock(
  database: Database,
  databaseUrl: string,
  backupDir: string,
  auth: AuthContext,
  ip: string,
): Promise<MockPurgeResult> {
  const { db } = database;
  const before = await mockSummary(db, auth.userId);
  const backup = await backupDatabase(databaseUrl, backupDir, { keep: Number.MAX_SAFE_INTEGER });

  await db.transaction(async (tx) => {
    for (const t of HISTORY_TABLES) await tx.execute(sql`DELETE FROM ${sql.identifier(t)}`);
    await tx.update(s.cashAccounts).set({ balance: 0 });
    await tx.update(s.stock).set({ onHand: 0, reserved: 0 });

    // Xodimlar — yumshoq o'chirish (audit tarixi ularga bog'langan qoladi).
    const users = await tx.select({ id: s.users.id }).from(s.users).where(mockUser(auth.userId));
    const ids = users.map((u) => u.id);
    if (ids.length > 0) {
      const list = sql.join(
        ids.map((id) => sql`${id}`),
        sql`, `,
      );
      await tx.execute(sql`DELETE FROM refresh_tokens WHERE user_id IN (${list})`);
      await tx.execute(sql`DELETE FROM passkeys WHERE user_id IN (${list})`);
      await tx.execute(sql`DELETE FROM push_subscriptions WHERE user_id IN (${list})`);
      await tx.execute(
        sql`UPDATE shops SET assigned_agent_id = NULL WHERE assigned_agent_id IN (${list})`,
      );
      await tx
        .update(s.users)
        .set({ deletedAt: new Date(), isActive: false, phone: null, login: null })
        .where(sql`${s.users.id} IN (${list})`);
    }

    await tx.update(s.shops).set({ balance: 0, lastOrderAt: null });
    await tx.execute(
      sql`DELETE a FROM addresses a JOIN shops sh ON sh.id = a.shop_id WHERE sh.name LIKE '%MOCK%'`,
    );
    await tx.delete(s.shops).where(MOCK_SHOP);
    await tx.delete(s.products).where(MOCK_PRODUCT);
    await tx.execute(
      sql`DELETE c FROM categories c LEFT JOIN products p ON p.category_id = c.id WHERE p.id IS NULL AND (c.name_uz LIKE '%MOCK%' OR c.name_ru LIKE '%MOCK%')`,
    );
    await tx.execute(
      sql`DELETE pl FROM price_lists pl LEFT JOIN shops sh ON sh.price_list_id = pl.id WHERE sh.id IS NULL AND pl.is_default = 0 AND pl.name LIKE '%MOCK%'`,
    );
    await audit(tx, auth, ip, 'setup.mock_purge', { ...before, backup: backup.file });
  });

  return {
    backupFile: backup.file,
    deleted: {
      orders: before.orders,
      payments: before.payments,
      mockShops: before.mockShops,
      mockProducts: before.mockProducts,
      mockUsers: before.mockUsers,
    },
  };
}

/* ------------------------------------------------------------------ B65: to'liq tozalash */

export async function resetSummary(db: DbExecutor): Promise<ResetSummary> {
  const live = sql`deleted_at IS NULL`;
  return {
    orders: await count(db, 'orders'),
    payments: await count(db, 'ledger_entries', sql`type LIKE 'PAYMENT_%'`),
    shops: await count(db, 'shops'),
    users: await count(db, 'users', live),
    products: await count(db, 'products', live),
    chat: await count(db, 'chat_messages'),
    stock: await count(db, 'stock', sql`on_hand > 0`),
  };
}

/**
 * To'liq tozalash (ishga tushirish, faqat ADMIN): avval zaxira; buyurtma, to'lov, kassa, qarz,
 * yetkazish va bildirishnoma tarixi har doim o'chadi, kassa balanslari 0. B92: qolganini admin
 * tanlaydi (`keep`): xodimlar, mahsulotlar (kategoriyalar bilan), magazinlar, ombor qoldig'i, chat.
 * Tozalayotgan admin va SMY (ilova yaratuvchisi) hech qachon o'chmaydi. Sozlamalar, obuna, narx
 * ro'yxatlari va audit jurnali qoladi (kim, qachon, nimani qoldirib tozalagani yoziladi).
 */
export async function resetAll(
  database: Database,
  databaseUrl: string,
  backupDir: string,
  auth: AuthContext,
  ip: string,
  keepList: readonly ResetKeepKey[] = RESET_KEEP_DEFAULT,
  /** B93: yuklangan fayllar papkasi (rasm, imzo, xarajat cheki) — ular ham o'chadi. */
  uploadDir?: string,
): Promise<ResetResult> {
  const { db } = database;
  const keep = new Set(keepList);
  /** Tranzaksiyadan keyin o'chiriladigan fayllar (kalitlar: `<papka>/<nom>`). */
  const fileKeys: string[] = [];
  const before = await resetSummary(db);
  // B94: rasmlar ham zaxiraga kiradi — tozalashda o'chadigan fayllar qaytariladigan bo'lsin.
  const backup = await backupDatabase(databaseUrl, backupDir, {
    keep: Number.MAX_SAFE_INTEGER,
    ...(uploadDir ? { uploadDir } : {}),
  });
  let users = 0;

  await db.transaction(async (tx) => {
    if (!keep.has('chat')) {
      for (const t of RESET_EXTRA_TABLES) await tx.execute(sql`DELETE FROM ${sql.identifier(t)}`);
    }
    for (const t of HISTORY_TABLES) await tx.execute(sql`DELETE FROM ${sql.identifier(t)}`);
    // B93: ish izlari — nakladnoy/hujjat raqamlari 1 dan, kirish urinishlari, "Faoliyat" jurnali
    // (oxirida faqat shu tozalash yozuvi qoladi).
    for (const t of RESET_TRACE_TABLES) await tx.execute(sql`DELETE FROM ${sql.identifier(t)}`);
    await tx.update(s.cashAccounts).set({ balance: 0 });

    if (keep.has('shops')) {
      // Buyurtma va to'lovlar o'chdi — magazin hisobi toza: qarz 0, blok yo'q, oxirgi buyurtma yo'q.
      await tx.update(s.shops).set({ balance: 0, lastOrderAt: null, creditBlocked: false });
    } else {
      const photos = await tx
        .select({ a: s.shops.photoKey, b: s.shops.ownerPhotoKey })
        .from(s.shops);
      for (const p of photos) for (const k of [p.a, p.b]) if (k) fileKeys.push(k);
      await tx.execute(sql`DELETE FROM addresses`);
      await tx.delete(s.shops);
    }

    if (!keep.has('staff')) {
      // Yumshoq o'chirish (audit tarixi bog'langan qoladi); o'zi va SMY qoladi.
      const rows = await tx
        .select({ id: s.users.id, avatar: s.users.avatarUrl })
        .from(s.users)
        .where(
          sql`${s.users.deletedAt} IS NULL AND ${s.users.id} <> ${auth.userId} AND ${s.users.role} <> 'VENDOR'`,
        );
      const ids = rows.map((u) => u.id);
      users = ids.length;
      for (const u of rows) if (u.avatar) fileKeys.push(u.avatar);
      if (ids.length > 0) {
        const list = sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        );
        await tx.execute(sql`DELETE FROM refresh_tokens WHERE user_id IN (${list})`);
        await tx.execute(sql`DELETE FROM passkeys WHERE user_id IN (${list})`);
        await tx.execute(sql`DELETE FROM push_subscriptions WHERE user_id IN (${list})`);
        if (keep.has('shops')) {
          await tx.execute(
            sql`UPDATE shops SET assigned_agent_id = NULL WHERE assigned_agent_id IN (${list})`,
          );
        }
        await tx
          .update(s.users)
          .set({
            deletedAt: new Date(),
            isActive: false,
            phone: null,
            login: null,
            email: null,
            avatarUrl: null,
          })
          .where(sql`${s.users.id} IN (${list})`);
      }
    }

    if (!keep.has('products')) {
      const imgs = await tx.select({ k: s.products.imageUrl }).from(s.products);
      for (const p of imgs) fileKeys.push(p.k);
      // Qoldiq va narx qatorlari mahsulot bilan birga o'chadi (cascade).
      await tx.delete(s.products);
      await tx.execute(sql`DELETE FROM categories`);
    } else if (keep.has('stock')) {
      // Buyurtmalar o'chdi — band qilingan miqdor bo'shaydi, qoldiq o'zi saqlanadi.
      await tx.update(s.stock).set({ reserved: 0 });
    } else {
      await tx.update(s.stock).set({ onHand: 0, reserved: 0 });
    }

    // B93: qurilmalardagi hujjat arxivi shu belgidan eskirganini biladi va tozalanadi.
    const resetAt = new Date().toISOString();
    await tx
      .insert(s.settings)
      .values({ key: RESET_MARKER_KEY, value: resetAt })
      .onDuplicateKeyUpdate({ set: { value: resetAt } });

    await audit(tx, auth, ip, 'setup.full_reset', {
      ...before,
      keep: [...keep],
      backup: backup.file,
    });
  });

  // B93: ish fayllari (yuk, yetkazish rasmi, imzo, xarajat cheki) — har doim; magazin, mahsulot,
  // xodim rasmlari — o'chganlariniki. Baza allaqachon toza: fayl o'chmasa ham xato emas.
  if (uploadDir) {
    const root = resolve(uploadDir);
    for (const folder of RESET_WORK_FOLDERS) {
      await rm(join(root, folder), { recursive: true, force: true }).catch(() => undefined);
    }
    for (const key of fileKeys) {
      const path = resolve(root, key.replace(/^\/api\/v1\/files\//, ''));
      if (!path.startsWith(`${root}${sep}`) || !UPLOAD_KEY_RE.test(key)) continue;
      await rm(path, { force: true }).catch(() => undefined);
    }
  }

  return {
    backupFile: backup.file,
    keep: RESET_KEEP_KEYS.filter((k) => keep.has(k)),
    deleted: {
      orders: before.orders,
      payments: before.payments,
      shops: keep.has('shops') ? 0 : before.shops,
      users,
      products: keep.has('products') ? 0 : before.products,
      chat: keep.has('chat') ? 0 : before.chat,
    },
  };
}
