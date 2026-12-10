/**
 * Admin Bosh sahifa (B18, docs/06 §2): KPI, savdo grafigi (7/30 kun), top magazinlar va
 * mahsulotlar, "Diqqat talab" ro'yxati, mini-xarita nuqtalari.
 */
import type { Dashboard } from '@barff/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  notInArray,
  sql,
} from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { imageUrl } from '../../lib/files';
import { daysBetween, dayEnd, dayStart, tashkentDaySql, todayIso } from '../finance/common';
import { addDays, formatMoney, formatUnits, parseIsoDay, toIsoDay } from '@barff/shared';
import { mapShops } from './map';

const MIN = 60_000;
const NEW_STALE_MIN = 30;
const NOT_ACCEPTED_MIN = 15;
/** Sotuv: bekor qilingan/rad etilganlar hisobga olinmaydi. */
const DEAD = ['CANCELLED', 'REJECTED'] as const;

function minusDays(iso: string, n: number): string {
  const d = parseIsoDay(iso);
  return d ? toIsoDay(addDays(d, -n)) : iso;
}

export async function dashboard(db: Db, days: number, now = new Date()): Promise<Dashboard> {
  const today = todayIso(now);
  const from = minusDays(today, days - 1);
  const start = dayStart(from);
  const end = dayEnd(today);
  const tStart = dayStart(today);
  const alive = and(isNull(s.orders.deletedAt), notInArray(s.orders.status, [...DEAD]));

  const [byStatus, todayRow, todayDel, salesRows, delRows, topShops, topProducts, shops] =
    await Promise.all([
      db
        .select({ status: s.orders.status, n: count() })
        .from(s.orders)
        .where(
          and(
            isNull(s.orders.deletedAt),
            inArray(s.orders.status, [
              'NEW',
              'CONFIRMED',
              'PICKING',
              'PICK_ISSUE',
              'READY',
              'ASSIGNED',
              'ACCEPTED',
              'ON_THE_WAY',
            ]),
          ),
        )
        .groupBy(s.orders.status),
      db
        .select({ n: count(), v: sql<string>`COALESCE(SUM(${s.orders.total}), 0)` })
        .from(s.orders)
        .where(and(alive, gte(s.orders.createdAt, tStart), lt(s.orders.createdAt, end))),
      db
        .select({ v: sql<string>`COALESCE(SUM(${s.orders.total}), 0)` })
        .from(s.orders)
        .where(
          and(
            eq(s.orders.status, 'DELIVERED'),
            isNull(s.orders.deletedAt),
            gte(s.orders.deliveredAt, tStart),
            lt(s.orders.deliveredAt, end),
          ),
        ),
      db
        .select({
          day: tashkentDaySql(s.orders.createdAt),
          v: sql<string>`COALESCE(SUM(${s.orders.total}), 0)`,
        })
        .from(s.orders)
        .where(and(alive, gte(s.orders.createdAt, start), lt(s.orders.createdAt, end)))
        .groupBy(tashkentDaySql(s.orders.createdAt)),
      db
        .select({
          day: tashkentDaySql(s.orders.deliveredAt),
          v: sql<string>`COALESCE(SUM(${s.orders.total}), 0)`,
        })
        .from(s.orders)
        .where(
          and(
            eq(s.orders.status, 'DELIVERED'),
            isNull(s.orders.deletedAt),
            gte(s.orders.deliveredAt, start),
            lt(s.orders.deliveredAt, end),
          ),
        )
        .groupBy(tashkentDaySql(s.orders.deliveredAt)),
      db
        .select({
          id: s.shops.publicId,
          name: s.shops.name,
          orders: count(),
          total: sql<string>`SUM(${s.orders.total})`,
        })
        .from(s.orders)
        .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
        .where(and(alive, gte(s.orders.createdAt, start), lt(s.orders.createdAt, end)))
        .groupBy(s.shops.id, s.shops.publicId, s.shops.name)
        .orderBy(desc(sql`SUM(${s.orders.total})`))
        .limit(5),
      db
        .select({
          id: s.products.publicId,
          name: s.products.nameUz,
          flavor: s.products.flavor,
          image: s.products.imageUrl,
          packs: sql<string>`SUM(COALESCE(${s.orderItems.pickedQty}, ${s.orderItems.qtyPacks}))`,
          total: sql<string>`SUM(${s.orderItems.lineTotal})`,
        })
        .from(s.orderItems)
        .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
        .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
        .where(and(alive, gte(s.orders.createdAt, start), lt(s.orders.createdAt, end)))
        .groupBy(
          s.products.id,
          s.products.publicId,
          s.products.nameUz,
          s.products.flavor,
          s.products.imageUrl,
        )
        .orderBy(desc(sql`SUM(${s.orderItems.lineTotal})`))
        .limit(6),
      mapShops(db, now),
    ]);

  const st = (list: readonly string[]) =>
    byStatus.filter((r) => list.includes(r.status)).reduce((a, r) => a + r.n, 0);
  const salesMap = new Map(salesRows.map((r) => [r.day, Number(r.v)]));
  const delMap = new Map(delRows.map((r) => [r.day, Number(r.v)]));

  return {
    days,
    kpi: {
      newOrders: st(['NEW']),
      inWarehouse: st(['CONFIRMED', 'PICKING', 'PICK_ISSUE', 'READY']),
      onTheWay: st(['ASSIGNED', 'ACCEPTED', 'ON_THE_WAY']),
      todayOrders: todayRow[0]?.n ?? 0,
      todaySales: Number(todayRow[0]?.v ?? 0),
      todayDelivered: Number(todayDel[0]?.v ?? 0),
      debtTotal: shops.reduce((a, x) => a + x.debt, 0),
      activeShops: shops.filter((x) => x.status === 'ACTIVE').length,
    },
    series: daysBetween(from, today).map((date) => ({
      date,
      sales: salesMap.get(date) ?? 0,
      delivered: delMap.get(date) ?? 0,
    })),
    topShops: topShops.map((r) => ({ ...r, total: Number(r.total) })),
    topProducts: topProducts.map((r) => ({
      id: r.id,
      name: r.name,
      flavor: r.flavor,
      imageUrl: imageUrl(r.image),
      packs: Number(r.packs),
      total: Number(r.total),
    })),
    attention: await attention(db, now, shops),
    map: {
      total: shops.length,
      noLocation: shops.filter((x) => x.lat === null || x.lng === null).length,
      points: shops
        .flatMap((x) =>
          x.lat !== null && x.lng !== null
            ? [{ id: x.id, lat: x.lat, lng: x.lng, tone: x.tone }]
            : [],
        )
        .slice(0, 1000),
    },
  };
}

async function attention(
  db: Db,
  now: Date,
  shops: Awaited<ReturnType<typeof mapShops>>,
): Promise<Dashboard['attention']> {
  const order = {
    id: s.orders.publicId,
    number: s.orders.number,
    shopName: s.shops.name,
    total: s.orders.total,
    createdAt: s.orders.createdAt,
    assignedAt: s.orders.assignedAt,
  };
  const [stale, issues, notAccepted, low] = await Promise.all([
    db
      .select(order)
      .from(s.orders)
      .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
      .where(
        and(
          isNull(s.orders.deletedAt),
          eq(s.orders.status, 'NEW'),
          lte(s.orders.createdAt, new Date(now.getTime() - NEW_STALE_MIN * MIN)),
        ),
      )
      .orderBy(asc(s.orders.createdAt))
      .limit(10),
    db
      .select(order)
      .from(s.orders)
      .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
      .where(and(isNull(s.orders.deletedAt), eq(s.orders.status, 'PICK_ISSUE')))
      .orderBy(asc(s.orders.createdAt))
      .limit(10),
    db
      .select({ ...order, courier: s.users.fullName })
      .from(s.orders)
      .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
      .leftJoin(s.users, eq(s.users.id, s.orders.courierId))
      .where(
        and(
          isNull(s.orders.deletedAt),
          eq(s.orders.status, 'ASSIGNED'),
          lte(s.orders.assignedAt, new Date(now.getTime() - NOT_ACCEPTED_MIN * MIN)),
        ),
      )
      .orderBy(asc(s.orders.assignedAt))
      .limit(10),
    db
      .select({
        id: s.products.publicId,
        name: s.products.nameUz,
        onHand: s.stock.onHand,
        reserved: s.stock.reserved,
        minLevel: s.stock.minLevel,
        packSize: s.products.packSize,
      })
      .from(s.stock)
      .innerJoin(s.products, eq(s.products.id, s.stock.productId))
      .where(
        and(
          eq(s.products.isActive, true),
          gt0(s.stock.minLevel),
          sql`${s.stock.onHand} - ${s.stock.reserved} < ${s.stock.minLevel}`,
        ),
      )
      .limit(10),
  ]);
  return [
    ...stale.map((o) => ({
      kind: 'NEW_STALE' as const,
      id: o.id,
      title: `${o.number} — ${o.shopName}`,
      subtitle: '',
      at: o.createdAt.toISOString(),
    })),
    ...issues.map((o) => ({
      kind: 'PICK_ISSUE' as const,
      id: o.id,
      title: `${o.number} — ${o.shopName}`,
      subtitle: '',
      at: o.createdAt.toISOString(),
    })),
    ...notAccepted.map((o) => ({
      kind: 'NOT_ACCEPTED' as const,
      id: o.id,
      title: `${o.number} — ${o.shopName}`,
      subtitle: o.courier ?? '',
      at: o.assignedAt?.toISOString() ?? null,
    })),
    ...shops
      .filter((x) => x.debt > 0 && x.debt > x.creditLimit)
      .sort((a, b) => b.debt - b.creditLimit - (a.debt - a.creditLimit))
      .slice(0, 10)
      .map((x) => ({
        kind: 'OVER_LIMIT' as const,
        id: x.id,
        title: x.name,
        subtitle: `${formatMoney(x.debt)} / ${formatMoney(x.creditLimit)}`,
        at: null,
      })),
    ...low.map((p) => ({
      kind: 'LOW_STOCK' as const,
      id: p.id,
      title: p.name,
      subtitle: `${formatUnits(p.onHand - p.reserved, p.packSize)} / ${formatUnits(p.minLevel, p.packSize)}`,
      at: null,
    })),
  ];
}

function gt0(col: typeof s.stock.minLevel) {
  return sql`${col} > 0`;
}
