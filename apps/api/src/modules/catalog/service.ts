/**
 * Katalog va narxlar — ma'lumotlar qatlami (docs/04 "Katalog", docs/03).
 * Diler o'z narx turidagi narxni ko'radi; qoldiq — faqat IN_STOCK / LOW / OUT.
 */
import {
  DEFAULT_CATEGORY,
  V2_SETTING_DEFAULTS,
  guessFlavor,
  latinToCyrillic,
  slugify,
  availabilityOf,
  type AdminProduct,
  type Category,
  type CategoryCreate,
  type CatalogProduct,
  type PriceList,
  type PriceListItemsResponse,
  type ProductInput,
  type ProductPatch,
} from '@barff/shared';
import { and, asc, count, desc, eq, inArray, isNull, like, or, sql, type SQL } from 'drizzle-orm';
import type { Db, DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { imageUrl } from '../../lib/files';
import { shopScope } from '../../lib/scope';
import { ulid } from '../../lib/ulid';
import type { AuthContext } from '../../plugins/auth';

/* ------------------------------------------------------------------ umumiy */

/** LIKE uchun maxsus belgilarni ekranlash. */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

function searchCondition(q: string | undefined): SQL | undefined {
  if (!q) return undefined;
  const p = likePattern(q);
  return or(
    like(s.products.nameUz, p),
    like(s.products.nameUzCyrl, p),
    like(s.products.nameRu, p),
    like(s.products.flavor, p),
    like(s.products.sku, p),
  );
}

const notDeleted = isNull(s.products.deletedAt);

export async function defaultPriceListId(db: DbExecutor): Promise<number | null> {
  const [row] = await db
    .select({ id: s.priceLists.id })
    .from(s.priceLists)
    .where(eq(s.priceLists.isDefault, true))
    .limit(1);
  return row?.id ?? null;
}

/**
 * Narx turi va minimal summa (docs/13 §4, §11). `shopId` berilsa — o'sha magazinniki (magazin
 * ko'rinmasa yoki o'chirilgan bo'lsa 404). Berilmasa — standart narx turi va umumiy sozlama.
 */
export async function shopPricing(
  db: Db,
  auth: AuthContext,
  shopId?: string,
): Promise<{ priceListId: number | null; minOrderAmount: number | null }> {
  const globalMin = async () => {
    const v = await settingValue(db, 'min_order_amount');
    return typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null;
  };
  if (shopId === undefined) {
    return { priceListId: await defaultPriceListId(db), minOrderAmount: await globalMin() };
  }
  const [shop] = await db
    .select({ priceListId: s.shops.priceListId, minOrderAmount: s.shops.minOrderAmount })
    .from(s.shops)
    .where(
      and(
        eq(s.shops.publicId, shopId),
        isNull(s.shops.deletedAt),
        shopScope(auth, await agentCanSeeAllShops(db)),
      ),
    )
    .limit(1);
  if (!shop) throw AppError.notFound('Magazin topilmadi');
  return {
    priceListId: shop.priceListId,
    minOrderAmount: shop.minOrderAmount ?? (await globalMin()),
  };
}

async function settingValue(db: DbExecutor, key: string): Promise<unknown> {
  const [row] = await db
    .select({ value: s.settings.value })
    .from(s.settings)
    .where(eq(s.settings.key, key))
    .limit(1);
  return row?.value;
}

/** `settings.agent_can_see_all_shops` (yo'q bo'lsa — v2 standart). */
export async function agentCanSeeAllShops(db: DbExecutor): Promise<boolean> {
  const value = await settingValue(db, 'agent_can_see_all_shops');
  return typeof value === 'boolean' ? value : V2_SETTING_DEFAULTS.agent_can_see_all_shops;
}

/* ------------------------------------------------------------------ kategoriyalar */

export async function listCategories(db: Db): Promise<Category[]> {
  const rows = await db
    .select()
    .from(s.categories)
    .orderBy(asc(s.categories.sort), asc(s.categories.nameUz));
  return rows.map((c) => ({
    slug: c.slug,
    name: { uz: c.nameUz, ru: c.nameRu },
    sort: c.sort,
    icon: c.icon,
  }));
}

/* ------------------------------------------------------------------ katalog */

export interface CatalogFilter {
  priceListId: number | null;
  /** Diler: narxsiz mahsulot ko'rsatilmaydi. */
  onlyPriced: boolean;
  q?: string | undefined;
  category?: string | undefined;
  productId?: string | undefined;
}

export async function listCatalog(db: Db, f: CatalogFilter): Promise<CatalogProduct[]> {
  const rows = await db
    .select({
      p: s.products,
      categorySlug: s.categories.slug,
      packPrice: s.priceListItems.packPrice,
      onHand: s.stock.onHand,
      reserved: s.stock.reserved,
      minLevel: s.stock.minLevel,
    })
    .from(s.products)
    .innerJoin(s.categories, eq(s.categories.id, s.products.categoryId))
    .leftJoin(
      s.priceListItems,
      and(
        eq(s.priceListItems.productId, s.products.id),
        eq(s.priceListItems.priceListId, f.priceListId ?? 0),
      ),
    )
    .leftJoin(s.stock, eq(s.stock.productId, s.products.id))
    .where(
      and(
        notDeleted,
        eq(s.products.isActive, true),
        f.onlyPriced ? sql`${s.priceListItems.packPrice} IS NOT NULL` : undefined,
        f.category ? eq(s.categories.slug, f.category) : undefined,
        f.productId ? eq(s.products.publicId, f.productId) : undefined,
        searchCondition(f.q),
      ),
    )
    .orderBy(asc(s.categories.sort), asc(s.products.sort), asc(s.products.nameUz));

  return rows.map(({ p, categorySlug, packPrice, onHand, reserved, minLevel }) => ({
    id: p.publicId,
    slug: p.slug,
    category: categorySlug,
    name: { uz: p.nameUz, uzCyrl: p.nameUzCyrl, ru: p.nameRu },
    flavor: p.flavor,
    volumeMl: p.volumeMl,
    measureUnit: p.measureUnit,
    packSize: p.packSize,
    packWeightG: p.packWeightG,
    shelfLifeDays: p.shelfLifeDays,
    imageUrl: imageUrl(p.imageUrl),
    barcode: p.barcode,
    packPrice: packPrice ?? null,
    availability: availabilityOf((onHand ?? 0) - (reserved ?? 0), minLevel ?? 0),
    isMock: p.isMock,
  }));
}

/* ------------------------------------------------------------------ admin: mahsulotlar */

export type ProductStatusFilter = 'active' | 'inactive' | 'all';

export interface AdminProductFilter {
  q?: string | undefined;
  category?: string | undefined;
  status?: ProductStatusFilter | undefined;
  productId?: string | undefined;
}

export async function listAdminProducts(db: Db, f: AdminProductFilter): Promise<AdminProduct[]> {
  const defaultId = await defaultPriceListId(db);
  const rows = await db
    .select({
      p: s.products,
      categorySlug: s.categories.slug,
      packPrice: s.priceListItems.packPrice,
      st: s.stock,
    })
    .from(s.products)
    .innerJoin(s.categories, eq(s.categories.id, s.products.categoryId))
    .leftJoin(
      s.priceListItems,
      and(
        eq(s.priceListItems.productId, s.products.id),
        eq(s.priceListItems.priceListId, defaultId ?? 0),
      ),
    )
    .leftJoin(s.stock, eq(s.stock.productId, s.products.id))
    .where(
      and(
        notDeleted,
        f.status === 'active' ? eq(s.products.isActive, true) : undefined,
        f.status === 'inactive' ? eq(s.products.isActive, false) : undefined,
        f.category ? eq(s.categories.slug, f.category) : undefined,
        f.productId ? eq(s.products.publicId, f.productId) : undefined,
        searchCondition(f.q),
      ),
    )
    .orderBy(asc(s.categories.sort), asc(s.products.sort), asc(s.products.nameUz));

  return rows.map(({ p, categorySlug, packPrice, st }) => {
    const onHand = st?.onHand ?? 0;
    const reserved = st?.reserved ?? 0;
    const minLevel = st?.minLevel ?? 0;
    return {
      id: p.publicId,
      slug: p.slug,
      categorySlug,
      name: { uz: p.nameUz, uzCyrl: p.nameUzCyrl, ru: p.nameRu },
      flavor: p.flavor,
      volumeMl: p.volumeMl,
      measureUnit: p.measureUnit,
      packSize: p.packSize,
      packWeightG: p.packWeightG,
      costPrice: p.costPrice,
      shelfLifeDays: p.shelfLifeDays,
      sku: p.sku,
      barcode: p.barcode,
      imageKey: p.imageUrl,
      imageUrl: imageUrl(p.imageUrl),
      isActive: p.isActive,
      sort: p.sort,
      isMock: p.isMock,
      defaultPackPrice: packPrice ?? null,
      stock: {
        onHand,
        reserved,
        available: onHand - reserved,
        minLevel: Math.round(minLevel / Math.max(p.packSize, 1)),
        location: st?.location ?? null,
      },
      availability: availabilityOf(onHand - reserved, minLevel),
      updatedAt: p.updatedAt.toISOString(),
    };
  });
}

export async function getAdminProduct(db: Db, publicId: string): Promise<AdminProduct> {
  const [row] = await listAdminProducts(db, { status: 'all', productId: publicId });
  if (!row) throw AppError.notFound('Mahsulot topilmadi');
  return row;
}

async function categoryId(db: DbExecutor, slug: string): Promise<number> {
  const [row] = await db
    .select({ id: s.categories.id })
    .from(s.categories)
    .where(eq(s.categories.slug, slug))
    .limit(1);
  if (!row) throw AppError.badRequest('Kategoriya topilmadi', { field: 'categorySlug' });
  return row.id;
}

/** Avtomatik slug asosi: nom + miqdor ("anor-sharbati-1000ml"). */
function autoSlug(d: Pick<ProductData, 'nameUz' | 'volumeMl' | 'measureUnit'>): string {
  const base = slugify(d.nameUz) || 'mahsulot';
  return `${base}-${String(d.volumeMl)}${d.measureUnit}`;
}

/** Band bo'lmagan slug: kerak bo'lsa "-2", "-3" ... qo'shiladi. */
async function freeSlug(db: DbExecutor, base: string): Promise<string> {
  for (let i = 1; i < 200; i += 1) {
    const slug = i === 1 ? base : `${base}-${String(i)}`;
    const [row] = await db
      .select({ id: s.products.id })
      .from(s.products)
      .where(eq(s.products.slug, slug))
      .limit(1);
    if (!row) return slug;
  }
  return `${base}-${ulid().slice(-6).toLowerCase()}`;
}

/**
 * Kategoriya tanlanmasa — tartib bo'yicha birinchisi. B35: bazada umuman kategoriya yo'q bo'lsa
 * (yangi o'rnatilgan server) — "Umumiy" o'zi yaratiladi, mahsulot saqlanadi.
 */
async function firstCategoryId(db: DbExecutor): Promise<number> {
  const [row] = await db
    .select({ id: s.categories.id })
    .from(s.categories)
    .orderBy(asc(s.categories.sort), asc(s.categories.id))
    .limit(1);
  if (row) return row.id;
  await db.insert(s.categories).values({
    slug: DEFAULT_CATEGORY.slug,
    nameUz: DEFAULT_CATEGORY.nameUz,
    nameRu: DEFAULT_CATEGORY.nameRu,
    sort: 0,
  });
  return categoryId(db, DEFAULT_CATEGORY.slug);
}

/** B35: yangi kategoriya (admin mahsulot formasidan). Shu nomli bo'lsa — o'sha qaytadi. */
export async function createCategory(db: Db, input: CategoryCreate): Promise<Category> {
  const name = input.name.trim();
  const [same] = await db.select().from(s.categories).where(eq(s.categories.nameUz, name)).limit(1);
  const toDto = (c: typeof s.categories.$inferSelect): Category => ({
    slug: c.slug,
    name: { uz: c.nameUz, ru: c.nameRu },
    sort: c.sort,
    icon: c.icon,
  });
  if (same) return toDto(same);
  const base = slugify(name) || 'kategoriya';
  let slug = base;
  for (let n = 2; ; n += 1) {
    const [taken] = await db
      .select({ id: s.categories.id })
      .from(s.categories)
      .where(eq(s.categories.slug, slug))
      .limit(1);
    if (!taken) break;
    slug = `${base}-${String(n)}`;
  }
  const [last] = await db
    .select({ sort: s.categories.sort })
    .from(s.categories)
    .orderBy(desc(s.categories.sort))
    .limit(1);
  await db.insert(s.categories).values({
    slug,
    nameUz: name,
    nameRu: name,
    sort: (last?.sort ?? 0) + 1,
  });
  const [created] = await db.select().from(s.categories).where(eq(s.categories.slug, slug));
  if (!created) throw AppError.badRequest('Kategoriya saqlanmadi');
  return toDto(created);
}

/** Standart narx turidagi 1 blok narxi (B30: forma ichidan). null — olib tashlash. */
async function setDefaultPrice(db: DbExecutor, productId: number, packPrice: number | null) {
  const listId = await defaultPriceListId(db);
  if (listId === null) return;
  if (packPrice === null) {
    await db
      .delete(s.priceListItems)
      .where(
        and(eq(s.priceListItems.priceListId, listId), eq(s.priceListItems.productId, productId)),
      );
    return;
  }
  await db
    .insert(s.priceListItems)
    .values({ priceListId: listId, productId, packPrice })
    .onDuplicateKeyUpdate({ set: { packPrice } });
}

async function assertSlugFree(db: DbExecutor, slug: string, exceptId?: number) {
  const [row] = await db
    .select({ id: s.products.id })
    .from(s.products)
    .where(eq(s.products.slug, slug))
    .limit(1);
  if (row && row.id !== exceptId) {
    throw AppError.conflict('Bu slug band', { field: 'slug' });
  }
}

async function assertSkuFree(db: DbExecutor, sku: string | null, exceptId?: number) {
  if (!sku) return;
  const [row] = await db
    .select({ id: s.products.id })
    .from(s.products)
    .where(eq(s.products.sku, sku))
    .limit(1);
  if (row && row.id !== exceptId) throw AppError.conflict('Bu SKU band', { field: 'sku' });
}

/** Validatsiyadan o'tgan kirish (productInputSchema.parse natijasi). */
export interface ProductData {
  slug?: string | undefined;
  categorySlug?: string | undefined;
  nameUz: string;
  nameUzCyrl?: string | undefined;
  nameRu?: string | undefined;
  flavor?: string | undefined;
  volumeMl: number;
  measureUnit: 'ml' | 'g';
  packPrice?: number | null | undefined;
  packSize: number;
  packWeightG: number | null;
  costPrice: number | null;
  shelfLifeDays: number | null;
  sku: string | null;
  barcode: string | null;
  imageKey: string;
  isActive: boolean;
  sort: number;
  minLevel: number;
  location: string | null;
}

function productColumns(d: Partial<ProductData>) {
  return {
    ...(d.slug !== undefined && { slug: d.slug }),
    ...(d.nameUz !== undefined && { nameUz: d.nameUz }),
    ...(d.nameUzCyrl !== undefined && { nameUzCyrl: d.nameUzCyrl }),
    ...(d.nameRu !== undefined && { nameRu: d.nameRu }),
    ...(d.flavor !== undefined && { flavor: d.flavor }),
    ...(d.volumeMl !== undefined && { volumeMl: d.volumeMl }),
    ...(d.measureUnit !== undefined && { measureUnit: d.measureUnit }),
    ...(d.packSize !== undefined && { packSize: d.packSize }),
    ...(d.packWeightG !== undefined && { packWeightG: d.packWeightG }),
    ...(d.costPrice !== undefined && { costPrice: d.costPrice }),
    ...(d.shelfLifeDays !== undefined && { shelfLifeDays: d.shelfLifeDays }),
    ...(d.sku !== undefined && { sku: d.sku }),
    ...(d.barcode !== undefined && { barcode: d.barcode }),
    ...(d.imageKey !== undefined && { imageUrl: d.imageKey }),
    ...(d.isActive !== undefined && { isActive: d.isActive }),
    ...(d.sort !== undefined && { sort: d.sort }),
  };
}

async function audit(
  db: DbExecutor,
  auth: AuthContext,
  ip: string,
  action: string,
  entity: string,
  entityId: string,
  before: unknown,
  after: unknown,
) {
  await db.insert(s.auditLogs).values({
    userId: auth.userId,
    action,
    entity,
    entityId,
    before: before ?? null,
    after: after ?? null,
    ip: ip.slice(0, 45),
  });
}

export async function createProduct(
  db: Db,
  auth: AuthContext,
  ip: string,
  d: ProductData,
): Promise<AdminProduct> {
  const publicId = ulid();
  await db.transaction(async (tx) => {
    // B30: sodda forma — bo'sh maydonlarni server to'ldiradi.
    const slug = d.slug ?? (await freeSlug(tx, autoSlug(d)));
    if (d.slug !== undefined) await assertSlugFree(tx, slug);
    await assertSkuFree(tx, d.sku);
    const catId = d.categorySlug ? await categoryId(tx, d.categorySlug) : await firstCategoryId(tx);
    const [res] = await tx.insert(s.products).values({
      publicId,
      categoryId: catId,
      slug,
      nameUz: d.nameUz,
      nameUzCyrl: d.nameUzCyrl ?? latinToCyrillic(d.nameUz),
      nameRu: d.nameRu ?? d.nameUz,
      flavor: d.flavor ?? guessFlavor(d.nameUz),
      volumeMl: d.volumeMl,
      measureUnit: d.measureUnit,
      packSize: d.packSize,
      packWeightG: d.packWeightG,
      costPrice: d.costPrice,
      shelfLifeDays: d.shelfLifeDays,
      sku: d.sku,
      barcode: d.barcode,
      imageUrl: d.imageKey,
      isActive: d.isActive,
      sort: d.sort,
    });
    await tx.insert(s.stock).values({
      productId: res.insertId,
      onHand: 0,
      reserved: 0,
      minLevel: d.minLevel * Math.max(d.packSize, 1),
      location: d.location,
    });
    if (d.packPrice != null) await setDefaultPrice(tx, res.insertId, d.packPrice);
    await audit(tx, auth, ip, 'product.create', 'product', publicId, null, d);
  });
  return getAdminProduct(db, publicId);
}

async function productRow(db: DbExecutor, publicId: string) {
  const [row] = await db
    .select()
    .from(s.products)
    .where(and(eq(s.products.publicId, publicId), notDeleted))
    .limit(1);
  if (!row) throw AppError.notFound('Mahsulot topilmadi');
  return row;
}

export async function updateProduct(
  db: Db,
  auth: AuthContext,
  ip: string,
  publicId: string,
  d: Partial<ProductData>,
): Promise<AdminProduct> {
  const before = await getAdminProduct(db, publicId);
  await db.transaction(async (tx) => {
    const row = await productRow(tx, publicId);
    if (d.slug !== undefined) await assertSlugFree(tx, d.slug, row.id);
    if (d.sku !== undefined) await assertSkuFree(tx, d.sku, row.id);
    const cols = {
      ...productColumns(d),
      ...(d.categorySlug !== undefined && { categoryId: await categoryId(tx, d.categorySlug) }),
    };
    if (Object.keys(cols).length > 0) {
      await tx.update(s.products).set(cols).where(eq(s.products.id, row.id));
    }
    if (d.packPrice !== undefined) await setDefaultPrice(tx, row.id, d.packPrice);
    const minUnits =
      d.minLevel === undefined ? undefined : d.minLevel * Math.max(d.packSize ?? row.packSize, 1);
    if (minUnits !== undefined || d.location !== undefined) {
      await tx
        .insert(s.stock)
        .values({
          productId: row.id,
          minLevel: minUnits ?? 0,
          location: d.location ?? null,
        })
        .onDuplicateKeyUpdate({
          set: {
            ...(minUnits !== undefined && { minLevel: minUnits }),
            ...(d.location !== undefined && { location: d.location }),
          },
        });
    }
    await audit(tx, auth, ip, 'product.update', 'product', publicId, before, d);
  });
  return getAdminProduct(db, publicId);
}

/**
 * Yumshoq o'chirish: buyurtmalar tarixida qoladi, katalogdan yo'qoladi.
 * Slug va SKU bo'shatiladi (yangi mahsulot shu nom bilan yaratilishi mumkin).
 */
export async function deleteProduct(
  db: Db,
  auth: AuthContext,
  ip: string,
  publicId: string,
): Promise<void> {
  const before = await getAdminProduct(db, publicId);
  await db.transaction(async (tx) => {
    const row = await productRow(tx, publicId);
    await tx
      .update(s.products)
      .set({
        deletedAt: new Date(),
        isActive: false,
        slug: `deleted-${publicId.toLowerCase()}`,
        sku: null,
      })
      .where(eq(s.products.id, row.id));
    await audit(tx, auth, ip, 'product.delete', 'product', publicId, before, null);
  });
}

/* ------------------------------------------------------------------ admin: narx turlari */

export async function listPriceLists(db: Db): Promise<PriceList[]> {
  const lists = await db.select().from(s.priceLists).orderBy(asc(s.priceLists.id));
  const shopCounts = await db
    .select({ id: s.shops.priceListId, n: count() })
    .from(s.shops)
    .where(isNull(s.shops.deletedAt))
    .groupBy(s.shops.priceListId);
  const pricedCounts = await db
    .select({ id: s.priceListItems.priceListId, n: count() })
    .from(s.priceListItems)
    .innerJoin(s.products, eq(s.products.id, s.priceListItems.productId))
    .where(notDeleted)
    .groupBy(s.priceListItems.priceListId);
  const dc = new Map(shopCounts.map((r) => [r.id, r.n]));
  const pc = new Map(pricedCounts.map((r) => [r.id, r.n]));
  return lists.map((l) => ({
    id: l.id,
    name: l.name,
    isDefault: l.isDefault,
    shopCount: dc.get(l.id) ?? 0,
    pricedCount: pc.get(l.id) ?? 0,
  }));
}

async function priceListById(db: Db, id: number): Promise<PriceList> {
  const found = (await listPriceLists(db)).find((l) => l.id === id);
  if (!found) throw AppError.notFound('Narx turi topilmadi');
  return found;
}

async function assertPriceListNameFree(db: DbExecutor, name: string, exceptId?: number) {
  const [row] = await db
    .select({ id: s.priceLists.id })
    .from(s.priceLists)
    .where(eq(s.priceLists.name, name))
    .limit(1);
  if (row && row.id !== exceptId) {
    throw AppError.conflict('Bu nomli narx turi bor', { field: 'name' });
  }
}

export async function createPriceList(
  db: Db,
  auth: AuthContext,
  ip: string,
  input: { name: string; copyFromId?: number | null | undefined; percent?: number | undefined },
): Promise<PriceList> {
  const id = await db.transaction(async (tx) => {
    await assertPriceListNameFree(tx, input.name);
    const [res] = await tx.insert(s.priceLists).values({ name: input.name, isDefault: false });
    if (input.copyFromId) {
      const source = await tx
        .select()
        .from(s.priceListItems)
        .where(eq(s.priceListItems.priceListId, input.copyFromId));
      if (source.length === 0) {
        const [exists] = await tx
          .select({ id: s.priceLists.id })
          .from(s.priceLists)
          .where(eq(s.priceLists.id, input.copyFromId));
        if (!exists) throw AppError.badRequest('Nusxa olinadigan narx turi topilmadi');
      }
      const factor = 1 + (input.percent ?? 0) / 100;
      const rows = source
        .map((r) => ({
          priceListId: res.insertId,
          productId: r.productId,
          packPrice: Math.round(r.packPrice * factor),
        }))
        .filter((r) => r.packPrice >= 1);
      if (rows.length > 0) await tx.insert(s.priceListItems).values(rows);
    }
    await audit(tx, auth, ip, 'price_list.create', 'price_list', String(res.insertId), null, input);
    return res.insertId;
  });
  return priceListById(db, id);
}

export async function updatePriceList(
  db: Db,
  auth: AuthContext,
  ip: string,
  id: number,
  patch: { name?: string | undefined; isDefault?: true | undefined },
): Promise<PriceList> {
  const before = await priceListById(db, id);
  await db.transaction(async (tx) => {
    if (patch.name !== undefined) {
      await assertPriceListNameFree(tx, patch.name, id);
      await tx.update(s.priceLists).set({ name: patch.name }).where(eq(s.priceLists.id, id));
    }
    if (patch.isDefault) {
      // Bitta standart narx turi: avval hammasi false, keyin shu.
      await tx.update(s.priceLists).set({ isDefault: false });
      await tx.update(s.priceLists).set({ isDefault: true }).where(eq(s.priceLists.id, id));
    }
    await audit(tx, auth, ip, 'price_list.update', 'price_list', String(id), before, patch);
  });
  return priceListById(db, id);
}

export async function getPriceListItems(db: Db, id: number): Promise<PriceListItemsResponse> {
  const priceList = await priceListById(db, id);
  const rows = await db
    .select({ p: s.products, packPrice: s.priceListItems.packPrice })
    .from(s.products)
    .innerJoin(s.categories, eq(s.categories.id, s.products.categoryId))
    .leftJoin(
      s.priceListItems,
      and(eq(s.priceListItems.productId, s.products.id), eq(s.priceListItems.priceListId, id)),
    )
    .where(notDeleted)
    .orderBy(asc(s.categories.sort), asc(s.products.sort), asc(s.products.nameUz));
  return {
    priceList,
    items: rows.map(({ p, packPrice }) => ({
      productId: p.publicId,
      name: { uz: p.nameUz, uzCyrl: p.nameUzCyrl, ru: p.nameRu },
      flavor: p.flavor,
      volumeMl: p.volumeMl,
      measureUnit: p.measureUnit,
      packSize: p.packSize,
      imageUrl: imageUrl(p.imageUrl),
      isActive: p.isActive,
      packPrice: packPrice ?? null,
    })),
  };
}

export async function updatePriceListItems(
  db: Db,
  auth: AuthContext,
  ip: string,
  id: number,
  items: readonly { productId: string; packPrice: number | null }[],
): Promise<PriceListItemsResponse> {
  await priceListById(db, id);
  await db.transaction(async (tx) => {
    const ids = items.map((i) => i.productId);
    const products = await tx
      .select({ id: s.products.id, publicId: s.products.publicId })
      .from(s.products)
      .where(and(inArray(s.products.publicId, ids), notDeleted));
    const byPublic = new Map(products.map((p) => [p.publicId, p.id]));
    const missing = ids.filter((pid) => !byPublic.has(pid));
    if (missing.length > 0) throw AppError.badRequest('Mahsulot topilmadi', { missing });

    const before = await tx
      .select({ productId: s.priceListItems.productId, packPrice: s.priceListItems.packPrice })
      .from(s.priceListItems)
      .where(
        and(
          eq(s.priceListItems.priceListId, id),
          inArray(s.priceListItems.productId, [...byPublic.values()]),
        ),
      );

    const toDelete: number[] = [];
    for (const item of items) {
      const productId = byPublic.get(item.productId);
      if (productId === undefined) continue;
      if (item.packPrice === null) {
        toDelete.push(productId);
        continue;
      }
      await tx
        .insert(s.priceListItems)
        .values({ priceListId: id, productId, packPrice: item.packPrice })
        .onDuplicateKeyUpdate({ set: { packPrice: item.packPrice } });
    }
    if (toDelete.length > 0) {
      await tx
        .delete(s.priceListItems)
        .where(
          and(eq(s.priceListItems.priceListId, id), inArray(s.priceListItems.productId, toDelete)),
        );
    }
    await audit(tx, auth, ip, 'price_list.items', 'price_list', String(id), before, items);
  });
  return getPriceListItems(db, id);
}

export type { ProductInput, ProductPatch };
