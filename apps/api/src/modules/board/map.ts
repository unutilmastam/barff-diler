/**
 * Magazinlar xaritasi (B18, docs/10 §B): barcha magazinlar yengil ko'rinishda — rang (holat),
 * o'lcham (oylik aylanma), "uxlab yotgan" belgisi. Filtrlash brauzerda va eksportda bir xil
 * (`filterMapShops`, packages/shared).
 */
import type { MapOrders, MapShop, MapShopTone, ShopMap } from '@barff/shared';
import { and, eq, gt, gte, inArray, isNull, lt, notInArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { dayStart, dayEnd, financeSettings, todayIso } from '../finance/common';
import { readSettings } from '../orders/service';
import { companyRequisites } from '../warehouse/service';
import type { Db } from '../../db/client';

const DAY_MS = 86_400_000;
export const SLEEP_DAYS_KEY = 'shop_sleep_days';
export const DEFAULT_SLEEP_DAYS = 14;
/** "Yangi" belgisi: shuncha kun ichida qo'shilgan magazin. */
const NEW_DAYS = 7;
/** Oylik aylanma darajalari (so'm): ≥ 10 mln — katta, ≥ 3 mln — o'rta. */
const VOLUME_LEVELS = [3_000_000, 10_000_000] as const;

export async function sleepDays(db: DbExecutor): Promise<number> {
  const v = (await readSettings(db, [SLEEP_DAYS_KEY])).get(SLEEP_DAYS_KEY);
  return typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : DEFAULT_SLEEP_DAYS;
}

export function volumeLevel(volume: number): 1 | 2 | 3 {
  if (volume >= VOLUME_LEVELS[1]) return 3;
  if (volume >= VOLUME_LEVELS[0]) return 2;
  return 1;
}

/** docs/10 §B jadvali: bloklangan → muddati o'tgan/limitdan oshgan → qarz → yangi → yaxshi. */
export function shopTone(x: {
  blocked: boolean;
  debt: number;
  creditLimit: number;
  overdue: boolean;
  isNew: boolean;
}): MapShopTone {
  if (x.blocked) return 'blocked';
  if (x.overdue || (x.debt > 0 && x.debt > x.creditLimit)) return 'overdue';
  if (x.debt > 0) return 'debt';
  if (x.isNew) return 'new';
  return 'ok';
}

const agent = alias(s.users, 'map_agent');
const creator = alias(s.users, 'map_creator');

export async function mapShops(
  db: DbExecutor,
  now = new Date(),
  where?: ReturnType<typeof eq>,
): Promise<MapShop[]> {
  const [cfg, sleep] = await Promise.all([financeSettings(db), sleepDays(db)]);
  const rows = await db
    .select({
      shop: s.shops,
      priceListName: s.priceLists.name,
      agentId: agent.publicId,
      agentName: agent.fullName,
      creatorId: creator.publicId,
      creatorName: creator.fullName,
    })
    .from(s.shops)
    .innerJoin(s.priceLists, eq(s.priceLists.id, s.shops.priceListId))
    .leftJoin(agent, eq(agent.id, s.shops.assignedAgentId))
    .leftJoin(creator, eq(creator.id, s.shops.createdBy))
    .where(where ? and(isNull(s.shops.deletedAt), where) : isNull(s.shops.deletedAt))
    .limit(5000);
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.shop.id);
  const monthAgo = new Date(now.getTime() - 30 * DAY_MS);
  const [volumes, oldest] = await Promise.all([
    db
      .select({ shopId: s.orders.shopId, v: sql<string>`COALESCE(SUM(${s.orders.total}), 0)` })
      .from(s.orders)
      .where(
        and(
          eq(s.orders.status, 'DELIVERED'),
          isNull(s.orders.deletedAt),
          gte(s.orders.deliveredAt, monthAgo),
          inArray(s.orders.shopId, ids),
        ),
      )
      .groupBy(s.orders.shopId),
    db
      .select({
        shopId: s.orders.shopId,
        at: sql<Date | string | null>`MIN(${s.orders.deliveredAt})`,
      })
      .from(s.orders)
      .where(
        and(
          eq(s.orders.status, 'DELIVERED'),
          isNull(s.orders.deletedAt),
          gt(s.orders.total, s.orders.paidAmount),
          inArray(s.orders.shopId, ids),
        ),
      )
      .groupBy(s.orders.shopId),
  ]);
  const volMap = new Map(volumes.map((v) => [v.shopId, Number(v.v)]));
  const oldMap = new Map(oldest.map((o) => [o.shopId, o.at ? new Date(o.at) : null]));
  return rows.map(({ shop, ...r }): MapShop => {
    const debt = Math.max(0, -shop.balance);
    const oldestAt = oldMap.get(shop.id) ?? null;
    const overdue =
      debt > 0 &&
      oldestAt !== null &&
      (now.getTime() - oldestAt.getTime()) / DAY_MS > cfg.creditTermDays;
    const volume = volMap.get(shop.id) ?? 0;
    const lastRef = shop.lastOrderAt ?? shop.createdAt;
    return {
      id: shop.publicId,
      name: shop.name,
      ownerFullName: shop.ownerFullName,
      phone: shop.ownerPhone,
      addressText: shop.addressText,
      landmark: shop.landmark,
      region: shop.region,
      district: shop.district,
      lat: shop.lat,
      lng: shop.lng,
      status: shop.status,
      tone: shopTone({
        blocked: shop.status === 'BLOCKED',
        debt,
        creditLimit: shop.creditLimit,
        overdue,
        isNew: now.getTime() - shop.createdAt.getTime() < NEW_DAYS * DAY_MS,
      }),
      debt,
      creditLimit: shop.creditLimit,
      creditBlocked: shop.creditBlocked,
      monthlyVolume: volume,
      sizeLevel: volumeLevel(volume),
      sleeping: now.getTime() - lastRef.getTime() > sleep * DAY_MS,
      lastOrderAt: shop.lastOrderAt?.toISOString() ?? null,
      createdAt: shop.createdAt.toISOString(),
      priceListId: shop.priceListId,
      priceListName: r.priceListName,
      agentId: r.agentId,
      agentName: r.agentName,
      createdById: r.creatorId,
      createdByName: r.creatorName,
    };
  });
}

export async function shopMap(db: Db, now = new Date()): Promise<ShopMap> {
  const [items, sleep, req] = await Promise.all([
    mapShops(db, now),
    sleepDays(db),
    companyRequisites(db),
  ]);
  const factory =
    typeof req.lat === 'number' && typeof req.lng === 'number'
      ? { lat: req.lat, lng: req.lng, name: req.name }
      : null;
  return { items, sleepDays: sleep, factory };
}

/** "Bugungi buyurtmalar" qatlami: yetkazish manzillari, holat ranglari. */
export async function mapOrders(db: Db, date: string | undefined): Promise<MapOrders> {
  const day = date ?? todayIso();
  const rows = await db
    .select({
      id: s.orders.publicId,
      number: s.orders.number,
      status: s.orders.status,
      total: s.orders.total,
      address: s.orders.addressSnapshot,
      shopName: s.shops.name,
    })
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .where(
      and(
        isNull(s.orders.deletedAt),
        notInArray(s.orders.status, ['CANCELLED']),
        gte(s.orders.createdAt, dayStart(day)),
        lt(s.orders.createdAt, dayEnd(day)),
      ),
    )
    .limit(2000);
  return {
    items: rows.map((r) => ({
      id: r.id,
      number: r.number,
      shopName: r.shopName,
      status: r.status,
      total: r.total,
      lat: r.address.lat,
      lng: r.address.lng,
    })),
  };
}
