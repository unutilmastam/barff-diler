import {
  DEFAULT_CREDIT_LIMIT,
  SHOP_DUPLICATE_RADIUS_M,
  SHOP_STALE_DAYS,
  distanceMeters,
  formatUzAddress,
  similarShopNames,
  type Shop,
  type ShopDuplicateCandidate,
  type ShopList,
  type ShopPatchResponse,
  type ShopSync,
  type ShopSort,
} from '@barff/shared';
import { and, asc, count, desc, eq, gt, isNull, like, lt, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { shopCreateSchema, shopPatchSchema } from '@barff/shared';
import type { z } from 'zod';
import type { Db, DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { logActivity } from '../activity/log';
import { AppError } from '../../lib/errors';
import { imageUrl } from '../../lib/files';
import { shopScope } from '../../lib/scope';
import { ulid } from '../../lib/ulid';
import type { AuthContext } from '../../plugins/auth';
import { agentCanSeeAllShops } from '../catalog/service';

/**
 * Magazinlar (docs/13 §5.1, §6, §11; B09). Diler (AGENT) barcha magazinlarni ko'radi
 * (`agent_can_see_all_shops`), faqat faol (ACTIVE) larini; tahrir — o'zi qo'shganini
 * to'g'ridan-to'g'ri, boshqasini `shop_change_requests` orqali (admin tasdiqlaydi).
 */

type ShopRow = typeof s.shops.$inferSelect;
interface Near {
  lat: number;
  lng: number;
}

const creator = alias(s.users, 'creator');

const SHOP_COLUMNS = {
  shop: s.shops,
  creatorName: creator.fullName,
};

/** Taxminiy masofa (metr) SQL'da — saralash uchun (kichik masofalarda haversine bilan bir xil). */
function distanceSql(near: Near): SQL<number> {
  return sql<number>`(111320 * SQRT(POW(${s.shops.lat} - ${near.lat}, 2) + POW((${s.shops.lng} - ${near.lng}) * COS(RADIANS(${near.lat})), 2)))`;
}

function isMine(row: ShopRow, auth: AuthContext): boolean {
  return row.createdBy === auth.userId || row.assignedAgentId === auth.userId;
}

/** Tahrirni to'g'ridan-to'g'ri qila oladimi (aks holda — so'rov). */
function canEditDirectly(row: ShopRow, auth: AuthContext): boolean {
  if (auth.role === 'ADMIN' || auth.role === 'MANAGER') return true;
  return auth.role === 'AGENT' && row.createdBy === auth.userId;
}

export function toShop(
  row: ShopRow,
  creatorName: string | null,
  auth: AuthContext,
  near?: Near,
): Shop {
  const lat = row.lat;
  const lng = row.lng;
  const distanceM =
    near && lat !== null && lng !== null ? Math.round(distanceMeters(near, { lat, lng })) : null;
  return {
    id: row.publicId,
    name: row.name,
    ownerFullName: row.ownerFullName,
    ownerPhone: row.ownerPhone,
    extraPhone: row.extraPhone,
    addressText: row.addressText,
    landmark: row.landmark,
    lat,
    lng,
    geoPrecision: row.geoPrecision,
    region: row.region,
    district: row.district,
    photoUrl: row.photoKey ? imageUrl(row.photoKey) : null,
    ownerPhotoUrl: row.ownerPhotoKey ? imageUrl(row.ownerPhotoKey) : null,
    status: row.status,
    debt: row.balance < 0 ? -row.balance : 0,
    creditLimit: row.creditLimit,
    lastOrderAt: row.lastOrderAt?.toISOString() ?? null,
    isMine: isMine(row, auth),
    canEdit: canEditDirectly(row, auth),
    createdByName: creatorName,
    distanceM,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Ko'rinish sharti: o'chirilmagan + rol bo'yicha; diler — faqat faol magazinlar. */
async function visibleWhere(db: DbExecutor, auth: AuthContext): Promise<SQL | undefined> {
  return and(
    isNull(s.shops.deletedAt),
    shopScope(auth, await agentCanSeeAllShops(db)),
    auth.role === 'AGENT' ? eq(s.shops.status, 'ACTIVE') : undefined,
  );
}

/* ------------------------------------------------------------------ ro'yxat */

export interface ShopListFilter {
  q?: string | undefined;
  near?: Near | undefined;
  mine?: boolean | undefined;
  debt?: boolean | undefined;
  stale?: boolean | undefined;
  sort?: ShopSort | undefined;
  page: number;
  limit: number;
}

function escapeLike(v: string): string {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function listShops(
  db: Db,
  auth: AuthContext,
  f: ShopListFilter,
  now = new Date(),
): Promise<ShopList> {
  const conds: (SQL | undefined)[] = [await visibleWhere(db, auth)];
  const q = f.q?.trim();
  if (q) {
    const pattern = `%${escapeLike(q)}%`;
    const digits = q.replace(/\D/g, '');
    conds.push(
      or(
        like(s.shops.name, pattern),
        like(s.shops.ownerFullName, pattern),
        like(s.shops.addressText, pattern),
        digits.length >= 3 ? like(s.shops.ownerPhone, `%${digits}%`) : undefined,
        digits.length >= 3 ? like(s.shops.extraPhone, `%${digits}%`) : undefined,
      ),
    );
  }
  if (f.mine) {
    conds.push(or(eq(s.shops.createdBy, auth.userId), eq(s.shops.assignedAgentId, auth.userId)));
  }
  if (f.debt) conds.push(lt(s.shops.balance, 0));
  if (f.stale) {
    const before = new Date(now.getTime() - SHOP_STALE_DAYS * 86_400_000);
    conds.push(or(isNull(s.shops.lastOrderAt), lt(s.shops.lastOrderAt, before)));
  }
  const where = and(...conds);

  const sort: ShopSort = f.sort ?? (f.near ? 'near' : 'lastOrder');
  const order: SQL[] =
    sort === 'near' && f.near
      ? [sql`${s.shops.lat} IS NULL`, asc(distanceSql(f.near)), desc(s.shops.lastOrderAt)]
      : sort === 'name'
        ? [asc(s.shops.name)]
        : [sql`${s.shops.lastOrderAt} IS NULL`, desc(s.shops.lastOrderAt), asc(s.shops.name)];

  const [rows, [total]] = await Promise.all([
    db
      .select(SHOP_COLUMNS)
      .from(s.shops)
      .leftJoin(creator, eq(creator.id, s.shops.createdBy))
      .where(where)
      .orderBy(...order, asc(s.shops.id))
      .limit(f.limit)
      .offset((f.page - 1) * f.limit),
    db.select({ n: count() }).from(s.shops).where(where),
  ]);
  return {
    items: rows.map((r) => toShop(r.shop, r.creatorName, auth, f.near)),
    total: total?.n ?? 0,
    page: f.page,
  };
}

export async function findVisible(
  db: DbExecutor,
  auth: AuthContext,
  publicId: string,
): Promise<{ shop: ShopRow; creatorName: string | null }> {
  const [row] = await db
    .select(SHOP_COLUMNS)
    .from(s.shops)
    .leftJoin(creator, eq(creator.id, s.shops.createdBy))
    .where(and(eq(s.shops.publicId, publicId), await visibleWhere(db, auth)))
    .limit(1);
  if (!row) throw AppError.notFound('Magazin topilmadi');
  return row;
}

export async function getShop(
  db: Db,
  auth: AuthContext,
  publicId: string,
  near?: Near,
): Promise<Shop> {
  const row = await findVisible(db, auth, publicId);
  return toShop(row.shop, row.creatorName, auth, near);
}

/* ------------------------------------------------------------------ dublikat */

/**
 * 50 m ichida nomi o'xshash yoki telefoni bir xil magazin; telefoni bir xil — masofadan qat'i nazar
 * (docs/13 §5.1). Diler ko'rmaydigan magazin ham hisobga olinadi (aks holda dublikat yaratiladi).
 */
export async function findDuplicates(
  db: DbExecutor,
  input: { name: string; ownerPhone: string; lat: number; lng: number },
  excludeId?: number,
): Promise<ShopDuplicateCandidate[]> {
  const dLat = (SHOP_DUPLICATE_RADIUS_M * 2) / 111_320;
  const dLng = dLat / Math.max(0.1, Math.cos((input.lat * Math.PI) / 180));
  const rows = await db
    .select()
    .from(s.shops)
    .where(
      and(
        isNull(s.shops.deletedAt),
        excludeId === undefined ? undefined : sql`${s.shops.id} <> ${excludeId}`,
        or(
          eq(s.shops.ownerPhone, input.ownerPhone),
          and(
            sql`${s.shops.lat} BETWEEN ${input.lat - dLat} AND ${input.lat + dLat}`,
            sql`${s.shops.lng} BETWEEN ${input.lng - dLng} AND ${input.lng + dLng}`,
          ),
        ),
      ),
    )
    .limit(50);
  const out: ShopDuplicateCandidate[] = [];
  for (const r of rows) {
    const samePhone = r.ownerPhone === input.ownerPhone || r.extraPhone === input.ownerPhone;
    const dist =
      r.lat === null || r.lng === null
        ? null
        : Math.round(distanceMeters(input, { lat: r.lat, lng: r.lng }));
    const near = dist !== null && dist <= SHOP_DUPLICATE_RADIUS_M;
    if (samePhone || (near && similarShopNames(r.name, input.name))) {
      out.push({
        id: r.publicId,
        name: r.name,
        ownerFullName: r.ownerFullName,
        addressText: r.addressText,
        distanceM: dist,
        samePhone,
      });
    }
  }
  return out.sort((a, b) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity)).slice(0, 5);
}

/* ------------------------------------------------------------------ yaratish */

export type ShopCreateInput = z.output<typeof shopCreateSchema>;
export type ShopPatchInput = z.output<typeof shopPatchSchema>;

async function defaultPriceListId(db: DbExecutor): Promise<number> {
  const [row] = await db
    .select({ id: s.priceLists.id })
    .from(s.priceLists)
    .orderBy(desc(s.priceLists.isDefault), asc(s.priceLists.id))
    .limit(1);
  if (!row) throw AppError.serviceUnavailable("Narx turi yo'q — avval admin narx turini yaratsin");
  return row.id;
}

/** Viloyat/tuman: berilgan bo'lsa — o'sha, aks holda geokoder komponentlaridan. */
function regionAndDistrict(input: {
  region?: string | undefined;
  district?: string | undefined;
  addressComponents?: { kind: string; name: string }[] | null | undefined;
}): { region: string; district: string } {
  const f = input.addressComponents ? formatUzAddress(input.addressComponents) : null;
  return {
    region: (input.region ?? f?.region ?? '').slice(0, 60),
    district: (input.district ?? f?.district ?? f?.locality ?? '').slice(0, 60),
  };
}

export async function createShop(
  db: Db,
  auth: AuthContext,
  input: ShopCreateInput,
  photoExists: (key: string) => boolean,
): Promise<{ shop: Shop; created: boolean }> {
  // Offline outbox qayta yuborsa — o'sha magazin (docs/13 §9).
  if (input.clientId) {
    const [existing] = await db
      .select(SHOP_COLUMNS)
      .from(s.shops)
      .leftJoin(creator, eq(creator.id, s.shops.createdBy))
      .where(eq(s.shops.clientId, input.clientId))
      .limit(1);
    if (existing) {
      if (existing.shop.createdBy !== auth.userId) throw AppError.conflict('client_id band');
      return { shop: toShop(existing.shop, existing.creatorName, auth), created: false };
    }
  }
  if (
    (input.photoKey && !photoExists(input.photoKey)) ||
    (input.ownerPhotoKey && !photoExists(input.ownerPhotoKey))
  ) {
    throw AppError.badRequest('Rasm topilmadi — qayta yuklang');
  }
  if (!input.force) {
    const candidates = await findDuplicates(db, input);
    if (candidates.length > 0) {
      throw new AppError(409, 'SHOP_DUPLICATE_SUSPECT', 'Bu magazin allaqachon bor emasmi?', {
        candidates,
      });
    }
  }
  const publicId = ulid();
  const { region, district } = regionAndDistrict(input);
  await db.transaction(async (tx) => {
    await tx.insert(s.shops).values({
      publicId,
      name: input.name,
      ownerFullName: input.ownerFullName,
      ownerPhone: input.ownerPhone,
      extraPhone: input.extraPhone ?? null,
      addressText: input.addressText,
      addressComponents: input.addressComponents ?? null,
      landmark: input.landmark ?? null,
      lat: Number(input.lat.toFixed(6)),
      lng: Number(input.lng.toFixed(6)),
      geoPrecision: input.geoPrecision,
      region,
      district,
      photoKey: input.photoKey ?? null,
      ownerPhotoKey: input.ownerPhotoKey ?? null,
      creditLimit: input.creditLimit ?? DEFAULT_CREDIT_LIMIT,
      priceListId: await defaultPriceListId(db),
      createdBy: auth.userId,
      assignedAgentId: auth.role === 'AGENT' ? auth.userId : null,
      clientId: input.clientId ?? null,
    });
    await logActivity(tx, auth, {
      action: 'SHOP_CREATED',
      entity: 'shop',
      entityId: publicId,
      summary: input.name,
      lat: input.lat,
      lng: input.lng,
    });
  });
  const row = await findVisible(db, auth, publicId);
  return { shop: toShop(row.shop, row.creatorName, auth), created: true };
}

/* ------------------------------------------------------------------ tahrir */

export function patchValues(p: ShopPatchInput): Partial<typeof s.shops.$inferInsert> {
  const v: Partial<typeof s.shops.$inferInsert> = {};
  if (p.name !== undefined) v.name = p.name;
  if (p.ownerFullName !== undefined) v.ownerFullName = p.ownerFullName;
  if (p.ownerPhone !== undefined) v.ownerPhone = p.ownerPhone;
  if (p.extraPhone !== undefined) v.extraPhone = p.extraPhone;
  if (p.addressText !== undefined) v.addressText = p.addressText;
  if (p.addressComponents !== undefined) v.addressComponents = p.addressComponents;
  if (p.landmark !== undefined) v.landmark = p.landmark;
  if (p.lat !== undefined) v.lat = Number(p.lat.toFixed(6));
  if (p.lng !== undefined) v.lng = Number(p.lng.toFixed(6));
  if (p.geoPrecision !== undefined) v.geoPrecision = p.geoPrecision;
  if (p.photoKey !== undefined) v.photoKey = p.photoKey;
  if (p.ownerPhotoKey !== undefined) v.ownerPhotoKey = p.ownerPhotoKey;
  if (p.creditLimit !== undefined) v.creditLimit = p.creditLimit;
  if (p.region !== undefined || p.district !== undefined || p.addressComponents) {
    const rd = regionAndDistrict(p);
    if (p.region !== undefined || p.addressComponents) v.region = rd.region;
    if (p.district !== undefined || p.addressComponents) v.district = rd.district;
  }
  return v;
}

export async function patchShop(
  db: Db,
  auth: AuthContext,
  publicId: string,
  patch: ShopPatchInput,
  photoExists: (key: string) => boolean,
): Promise<ShopPatchResponse> {
  const current = await findVisible(db, auth, publicId);
  if ((patch.lat === undefined) !== (patch.lng === undefined)) {
    throw AppError.badRequest('lat va lng birga yuboriladi');
  }
  if (
    (patch.photoKey && !photoExists(patch.photoKey)) ||
    (patch.ownerPhotoKey && !photoExists(patch.ownerPhotoKey))
  ) {
    throw AppError.badRequest('Rasm topilmadi — qayta yuklang');
  }
  const values = patchValues(patch);
  if (Object.keys(values).length === 0) {
    return {
      applied: true,
      shop: toShop(current.shop, current.creatorName, auth),
      requestId: null,
    };
  }
  if (canEditDirectly(current.shop, auth)) {
    await db.transaction(async (tx) => {
      await tx.update(s.shops).set(values).where(eq(s.shops.id, current.shop.id));
      // B70: qarz limiti o'zgarishi — audit jurnaliga (kim, qachon, qanchadan qanchaga).
      if (values.creditLimit !== undefined && values.creditLimit !== current.shop.creditLimit) {
        await tx.insert(s.auditLogs).values({
          userId: auth.userId,
          action: 'shop.credit_limit',
          entity: 'shop',
          entityId: current.shop.publicId,
          before: { creditLimit: current.shop.creditLimit },
          after: { creditLimit: values.creditLimit },
          ip: null,
        });
      }
    });
    const row = await findVisible(db, auth, publicId);
    return { applied: true, shop: toShop(row.shop, row.creatorName, auth), requestId: null };
  }
  // Boshqa dilerning magazini — admin tasdig'iga so'rov.
  const requestId = ulid();
  await db.insert(s.shopChangeRequests).values({
    publicId: requestId,
    shopId: current.shop.id,
    requestedBy: auth.userId,
    changes: JSON.parse(JSON.stringify(patch)) as Record<string, unknown>,
  });
  return {
    applied: false,
    shop: toShop(current.shop, current.creatorName, auth),
    requestId,
  };
}

/* ------------------------------------------------------------------ offline sinxron */

export async function syncShops(
  db: Db,
  auth: AuthContext,
  since: Date | undefined,
  now = new Date(),
): Promise<ShopSync> {
  const scope = shopScope(auth, await agentCanSeeAllShops(db));
  const changed = since ? gt(s.shops.updatedAt, since) : undefined;
  const [rows, removedRows] = await Promise.all([
    db
      .select(SHOP_COLUMNS)
      .from(s.shops)
      .leftJoin(creator, eq(creator.id, s.shops.createdBy))
      .where(and(await visibleWhere(db, auth), changed))
      .orderBy(asc(s.shops.updatedAt))
      .limit(5000),
    since
      ? db
          .select({ id: s.shops.publicId })
          .from(s.shops)
          .where(
            and(
              scope,
              or(
                gt(s.shops.deletedAt, since),
                and(
                  gt(s.shops.updatedAt, since),
                  auth.role === 'AGENT' ? eq(s.shops.status, 'BLOCKED') : sql`FALSE`,
                ),
              ),
            ),
          )
      : Promise.resolve([]),
  ]);
  return {
    items: rows.map((r) => toShop(r.shop, r.creatorName, auth)),
    removed: removedRows.map((r) => r.id),
    serverTime: now.toISOString(),
  };
}
