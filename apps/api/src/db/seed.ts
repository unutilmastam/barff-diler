import bcrypt from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import { DEFAULT_CASH_ACCOUNTS, DEFAULT_EXPENSE_CATEGORIES } from '@barff/shared';
import { DEV_LICENSE_SECRET } from '../config';
import { ulid } from '../lib/ulid';
import { initSubscription } from '../modules/license/service';
import type { Database } from './client';
import * as s from './schema';
import {
  MOCK_MONTHLY_FEE,
  MOCK_PACK_SIZE,
  MOCK_REGION,
  MOCK_VOLUME_ML,
  SEED_CATEGORIES,
  SEED_PRODUCTS,
  SEED_SETTINGS,
  SEED_SHOPS,
  SEED_STAFF,
  VIP_DISCOUNT_PERCENT,
} from './seed-data';

export const DEFAULT_SEED_PASSWORD = 'barff-mock-2026';
const BCRYPT_COST = 11; // docs/07

export interface SeedOptions {
  password?: string;
  /** Avval barcha jadvallarni tozalash (faqat dev/test). */
  reset?: boolean;
  log?: (msg: string) => void;
  /** Obuna imzosi kaliti (server .env dagi LICENSE_SECRET bilan bir xil bo'lishi kerak). */
  licenseSecret?: string;
}

export interface SeedResult {
  skipped: boolean;
  users: number;
  shops: number;
  products: number;
}

/** Barcha jadvallar (FK tartibiga bog'liq emas — FOREIGN_KEY_CHECKS o'chiriladi). */
const ALL_TABLES = [
  'auth_throttle',
  'staff_debts',
  'staff_handovers',
  'payment_allocations',
  'cash_movements',
  'cash_closings',
  'expenses',
  'expense_categories',
  'cash_accounts',
  'telegram_outbox',
  'telegram_actions',
  'telegram_link_codes',
  'telegram_chats',
  'telegram_event_routes',
  'telegram_personal_routes',
  'telegram_key_sessions',
  'telegram_role_keys',
  'telegram_bot',
  'notification_marks',
  'positions',
  'tracking_alerts',
  'order_tracking',
  'receipts',
  'activity_log',
  'order_counters',
  'audit_logs',
  'notifications',
  'push_subscriptions',
  'ledger_entries',
  'stock_movements',
  'order_files',
  'order_events',
  'order_items',
  'orders',
  'delivery_trips',
  'courier_live',
  'stock',
  'price_list_items',
  'products',
  'categories',
  'addresses',
  'shop_change_requests',
  'shops',
  'price_lists',
  'refresh_tokens',
  'passkeys',
  'staff_devices',
  'shortage_reports',
  'chat_reads',
  'chat_messages',
  'debt_events',
  'users',
  'settings',
  'subscription_events',
  'subscription_payments',
  'subscription',
  'geo_cache',
  'geo_usage',
] as const;

export async function resetDatabase(database: Database): Promise<void> {
  const conn = await database.pool.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of ALL_TABLES) await conn.query(`TRUNCATE TABLE \`${t}\``);
    // Migratsiya yaratgan standart kassalar va xarajat kategoriyalari (B17) — qayta.
    await conn.query('INSERT INTO cash_accounts (name, type, sort_order) VALUES ?', [
      DEFAULT_CASH_ACCOUNTS.map((a, i) => [a.name, a.type, i + 1]),
    ]);
    await conn.query('INSERT INTO expense_categories (name, icon, sort_order) VALUES ?', [
      DEFAULT_EXPENSE_CATEGORIES.map((c, i) => [c.name, c.icon, i + 1]),
    ]);
  } finally {
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    conn.release();
  }
}

/** MOCK seed. Idempotent: admin mavjud bo'lsa — o'tkazib yuboriladi (reset bo'lmasa). */
export async function seed(database: Database, opts: SeedOptions = {}): Promise<SeedResult> {
  const log = opts.log ?? console.log;
  const password = opts.password ?? DEFAULT_SEED_PASSWORD;
  if (password.length < 8) throw new Error('Seed paroli kamida 8 belgi');
  if (opts.reset) {
    log('Jadvallar tozalanmoqda…');
    await resetDatabase(database);
  }

  const { db } = database;
  const admin = SEED_STAFF[0];
  if (!admin) throw new Error('SEED_STAFF bo‘sh');
  const existing = await db
    .select({ id: s.users.id })
    .from(s.users)
    .where(eq(s.users.phone, admin.phone));
  if (existing.length > 0) {
    log('Seed allaqachon bajarilgan — o‘tkazib yuborildi (qayta: --reset).');
    return { skipped: true, users: 0, shops: 0, products: 0 };
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  await db.transaction(async (tx) => {
    // Narx turlari
    await tx.insert(s.priceLists).values([
      { name: 'Ulgurji (MOCK)', isDefault: true },
      { name: 'VIP (MOCK)', isDefault: false },
    ]);
    const lists = await tx.select().from(s.priceLists);
    const listId = (name: string) => {
      const found = lists.find((l) => l.name === name);
      if (!found) throw new Error(`price list ${name}`);
      return found.id;
    };
    const wholesaleId = listId('Ulgurji (MOCK)');
    const vipId = listId('VIP (MOCK)');

    // Xodimlar
    await tx.insert(s.users).values(
      SEED_STAFF.map((u) => ({
        publicId: ulid(),
        phone: u.phone,
        passwordHash,
        fullName: u.fullName,
        role: u.role,
        vehicle: u.vehicle ?? null,
        courierStatus: u.role === 'COURIER' ? ('FREE' as const) : null,
      })),
    );

    // Magazinlar (v2): diler (AGENT) ro'yxatdan o'tkazgan
    const staff = await tx.select({ id: s.users.id, phone: s.users.phone }).from(s.users);
    const staffId = (key: string) => {
      const u = SEED_STAFF.find((x) => x.key === key);
      const row = staff.find((x) => x.phone === u?.phone);
      if (!row) throw new Error(`staff ${key}`);
      return row.id;
    };
    await tx.insert(s.shops).values(
      SEED_SHOPS.map((sh) => ({
        publicId: ulid(),
        name: sh.name,
        ownerFullName: sh.ownerFullName,
        ownerPhone: sh.ownerPhone,
        addressText: sh.addressText,
        landmark: sh.landmark,
        lat: sh.lat,
        lng: sh.lng,
        geoPrecision: sh.geoPrecision,
        region: MOCK_REGION,
        district: sh.district,
        priceListId: sh.priceList === 'vip' ? vipId : wholesaleId,
        creditLimit: sh.creditLimit,
        status: 'ACTIVE' as const,
        createdBy: staffId(sh.createdBy),
        assignedAgentId: staffId(sh.createdBy),
        notes: 'MOCK seed',
      })),
    );

    // Kategoriyalar
    await tx.insert(s.categories).values([...SEED_CATEGORIES]);
    const cats = await tx.select().from(s.categories);

    // Mahsulotlar + narxlar + qoldiq
    for (const [i, p] of SEED_PRODUCTS.entries()) {
      const cat = cats.find((c) => c.slug === p.category);
      if (!cat) throw new Error(`category ${p.category}`);
      const slug = `${p.flavor}-${MOCK_VOLUME_ML}`;
      const [prodRes] = await tx.insert(s.products).values({
        publicId: ulid(),
        slug,
        categoryId: cat.id,
        nameUz: `${p.nameUz} ${MOCK_VOLUME_ML} ml`,
        nameUzCyrl: `${p.nameUzCyrl} ${MOCK_VOLUME_ML} мл`,
        nameRu: `${p.nameRu} ${MOCK_VOLUME_ML} мл`,
        flavor: p.flavor,
        volumeMl: MOCK_VOLUME_ML,
        packSize: MOCK_PACK_SIZE,
        sku: `MOCK-${slug.toUpperCase()}`,
        // MOCK rasm: assets/products/<ta'm>/…-480.webp (lib/files.ts ProductImageStore)
        imageUrl: `products/mock-${p.flavor}.webp`,
        isActive: true,
        sort: i + 1,
        isMock: true,
      });
      const productId = prodRes.insertId;
      await tx.insert(s.priceListItems).values([
        { priceListId: wholesaleId, productId, packPrice: p.packPrice },
        {
          priceListId: vipId,
          productId,
          // butun so'mga yaxlitlash (1000 ga)
          packPrice: Math.round((p.packPrice * (100 - VIP_DISCOUNT_PERCENT)) / 100 / 1000) * 1000,
        },
      ]);
      // Qoldiq donada saqlanadi (seed-data blokda).
      await tx.insert(s.stock).values({
        productId,
        onHand: p.onHand * MOCK_PACK_SIZE,
        reserved: 0,
        minLevel: 10 * MOCK_PACK_SIZE,
        location: p.location,
      });
      if (p.onHand > 0) {
        await tx.insert(s.stockMovements).values({
          productId,
          type: 'IN',
          qty: p.onHand * MOCK_PACK_SIZE,
          note: 'MOCK boshlang‘ich qoldiq',
        });
      }
    }

    // Sozlamalar
    await tx
      .insert(s.settings)
      .values(Object.entries(SEED_SETTINGS).map(([key, value]) => ({ key, value })))
      .onDuplicateKeyUpdate({ set: { value: sql`VALUES(\`value\`)` } });

    // Obuna (docs/09): 30 kunlik ACTIVE, summa — MOCK (SAVOLLAR #29).
    await initSubscription(tx, opts.licenseSecret ?? DEV_LICENSE_SECRET, new Date(), {
      clientName: 'BARFF',
      plan: 'Standart (MOCK)',
      monthlyFee: MOCK_MONTHLY_FEE,
      days: 30,
    });
  });

  const result: SeedResult = {
    skipped: false,
    users: SEED_STAFF.length,
    shops: SEED_SHOPS.length,
    products: SEED_PRODUCTS.length,
  };
  log(
    `MOCK seed: ${String(result.users)} foydalanuvchi, ${String(result.shops)} magazin, ${String(result.products)} mahsulot, 30 kunlik obuna. ` +
      `Parol: ${opts.password ? '(SEED_PASSWORD)' : DEFAULT_SEED_PASSWORD} — faqat sinov uchun!`,
  );
  return result;
}
