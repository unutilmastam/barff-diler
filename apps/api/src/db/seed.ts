import bcrypt from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import { ulid } from '../lib/ulid';
import type { Database } from './client';
import * as s from './schema';
import {
  MOCK_PACK_SIZE,
  MOCK_REGION,
  MOCK_VOLUME_ML,
  SEED_CATEGORIES,
  SEED_DEALERS,
  SEED_PRODUCTS,
  SEED_SETTINGS,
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
}

export interface SeedResult {
  skipped: boolean;
  users: number;
  dealers: number;
  products: number;
}

/** Barcha jadvallar (FK tartibiga bog'liq emas — FOREIGN_KEY_CHECKS o'chiriladi). */
const ALL_TABLES = [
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
  'stock',
  'price_list_items',
  'products',
  'categories',
  'addresses',
  'dealer_members',
  'dealers',
  'price_lists',
  'refresh_tokens',
  'users',
  'settings',
  'dealer_applications',
] as const;

export async function resetDatabase(database: Database): Promise<void> {
  const conn = await database.pool.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of ALL_TABLES) await conn.query(`TRUNCATE TABLE \`${t}\``);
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
    return { skipped: true, users: 0, dealers: 0, products: 0 };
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

    // Dilerlar: user + dealer + member + manzil
    for (const d of SEED_DEALERS) {
      const [userRes] = await tx.insert(s.users).values({
        publicId: ulid(),
        phone: d.phone,
        passwordHash,
        fullName: d.contactName,
        role: 'DEALER',
      });
      const [dealerRes] = await tx.insert(s.dealers).values({
        publicId: ulid(),
        companyName: d.companyName,
        contactName: d.contactName,
        contactPhone: d.phone,
        region: MOCK_REGION,
        district: d.district,
        priceListId: d.priceList === 'vip' ? vipId : wholesaleId,
        creditLimit: d.creditLimit,
        status: 'ACTIVE',
        notes: 'MOCK seed',
      });
      await tx.insert(s.dealerMembers).values({
        dealerId: dealerRes.insertId,
        userId: userRes.insertId,
        isOwner: true,
      });
      await tx.insert(s.addresses).values({
        dealerId: dealerRes.insertId,
        label: d.address.label,
        addressText: d.address.text,
        landmark: d.address.landmark,
        lat: d.address.lat,
        lng: d.address.lng,
        contactName: d.contactName,
        contactPhone: d.phone,
        isDefault: true,
      });
    }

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
      await tx.insert(s.stock).values({
        productId,
        onHand: p.onHand,
        reserved: 0,
        minLevel: 10,
        location: p.location,
      });
      if (p.onHand > 0) {
        await tx.insert(s.stockMovements).values({
          productId,
          type: 'IN',
          qty: p.onHand,
          note: 'MOCK boshlang‘ich qoldiq',
        });
      }
    }

    // Sozlamalar
    await tx
      .insert(s.settings)
      .values(Object.entries(SEED_SETTINGS).map(([key, value]) => ({ key, value })))
      .onDuplicateKeyUpdate({ set: { value: sql`VALUES(\`value\`)` } });
  });

  const result: SeedResult = {
    skipped: false,
    users: SEED_STAFF.length + SEED_DEALERS.length,
    dealers: SEED_DEALERS.length,
    products: SEED_PRODUCTS.length,
  };
  log(
    `MOCK seed: ${String(result.users)} foydalanuvchi, ${String(result.dealers)} diler, ${String(result.products)} mahsulot. ` +
      `Parol: ${opts.password ? '(SEED_PASSWORD)' : DEFAULT_SEED_PASSWORD} — faqat sinov uchun!`,
  );
  return result;
}
