import {
  FINAL_STATUSES,
  addDays,
  tashkentDate,
  toIsoDay,
  type AgentHome,
  type AgentOrderTab,
  type AgentStats,
  type FrequentProducts,
  type OrderList,
  type OrderStatus,
  type StatsPeriod,
  type SyncResponse,
} from '@barff/shared';
import { and, count, desc, eq, gte, gt, isNull, lt, notInArray, sql, sum } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { shopScope } from '../../lib/scope';
import type { AuthContext } from '../../plugins/auth';
import { agentCanSeeAllShops } from '../catalog/service';
import { listShops, syncShops } from '../shops/service';
import { bonusUnitPriceSql } from '../invoices/service';
import { agentConfig, orderSummaries } from './service';

/** Toshkent kunining boshi (UTC instant). */
function tashkentDayStart(now: Date, offsetDays = 0): Date {
  const d = addDays(tashkentDate(now), offsetDays);
  return new Date(Date.UTC(d.y, d.m - 1, d.d) - 5 * 60 * 60 * 1000);
}

/** Bekor/rad qilinganlar hisobga kirmaydi. */
const COUNTED = notInArray(s.orders.status, ['CANCELLED', 'REJECTED']);
const ACTIVE = notInArray(s.orders.status, [...FINAL_STATUSES]);

function mineWhere(auth: AuthContext) {
  return and(eq(s.orders.agentId, auth.userId), isNull(s.orders.deletedAt));
}

async function periodTotals(db: Db, auth: AuthContext, from: Date, to: Date) {
  const range = and(gte(s.orders.createdAt, from), lt(s.orders.createdAt, to));
  const [[orders], [shops], [delivered]] = await Promise.all([
    db
      .select({ n: count(), amount: sum(s.orders.total) })
      .from(s.orders)
      .where(and(mineWhere(auth), COUNTED, range)),
    db
      .select({ n: count() })
      .from(s.shops)
      .where(
        and(
          eq(s.shops.createdBy, auth.userId),
          isNull(s.shops.deletedAt),
          gte(s.shops.createdAt, from),
          lt(s.shops.createdAt, to),
        ),
      ),
    db
      .select({ n: count() })
      .from(s.orders)
      .where(
        and(
          mineWhere(auth),
          eq(s.orders.status, 'DELIVERED'),
          gte(s.orders.deliveredAt, from),
          lt(s.orders.deliveredAt, to),
        ),
      ),
  ]);
  return {
    orders: orders?.n ?? 0,
    amount: Number(orders?.amount ?? 0),
    newShops: shops?.n ?? 0,
    delivered: delivered?.n ?? 0,
  };
}

/** B41: 7 kun — kunlik yangi magazinlar va yetkazilganlar (Toshkent sanasi bo'yicha). */
async function weekExtras(db: Db, auth: AuthContext, now: Date) {
  const from = tashkentDayStart(now, -6);
  const to = tashkentDayStart(now, 1);
  const shopDay = sql<string>`DATE_FORMAT(DATE_ADD(${s.shops.createdAt}, INTERVAL 5 HOUR), '%Y-%m-%d')`;
  const delDay = sql<string>`DATE_FORMAT(DATE_ADD(${s.orders.deliveredAt}, INTERVAL 5 HOUR), '%Y-%m-%d')`;
  const [shops, delivered] = await Promise.all([
    db
      .select({ date: shopDay, n: count() })
      .from(s.shops)
      .where(
        and(
          eq(s.shops.createdBy, auth.userId),
          isNull(s.shops.deletedAt),
          gte(s.shops.createdAt, from),
          lt(s.shops.createdAt, to),
        ),
      )
      .groupBy(shopDay),
    db
      .select({ date: delDay, n: count() })
      .from(s.orders)
      .where(
        and(
          mineWhere(auth),
          eq(s.orders.status, 'DELIVERED'),
          gte(s.orders.deliveredAt, from),
          lt(s.orders.deliveredAt, to),
        ),
      )
      .groupBy(delDay),
  ]);
  return {
    shops: new Map(shops.map((r) => [r.date, r.n])),
    delivered: new Map(delivered.map((r) => [r.date, r.n])),
  };
}

/** B89: agent bergan bonus bloklari — bugun va oy boshidan (Toshkent), bekor qilinganlarsiz. */
async function bonusTotals(db: Db, auth: AuthContext, now: Date) {
  const t = tashkentDate(now);
  const monthStart = new Date(Date.UTC(t.y, t.m - 1, 1) - 5 * 60 * 60 * 1000);
  const dayStart = tashkentDayStart(now);
  const [row] = await db
    .select({
      month: sql<number>`COALESCE(SUM(${s.orderItems.qtyPacks}), 0)`.mapWith(Number),
      today:
        sql<number>`COALESCE(SUM(CASE WHEN ${s.orders.createdAt} >= ${dayStart} THEN ${s.orderItems.qtyPacks} ELSE 0 END), 0)`.mapWith(
          Number,
        ),
      monthOrders: sql<number>`COUNT(DISTINCT ${s.orders.id})`.mapWith(Number),
      monthValue:
        sql<number>`COALESCE(SUM(${s.orderItems.qtyPacks} * ${bonusUnitPriceSql}), 0)`.mapWith(
          Number,
        ),
      todayValue:
        sql<number>`COALESCE(SUM(CASE WHEN ${s.orders.createdAt} >= ${dayStart} THEN ${s.orderItems.qtyPacks} * ${bonusUnitPriceSql} ELSE 0 END), 0)`.mapWith(
          Number,
        ),
    })
    .from(s.orderItems)
    .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
    .where(
      and(
        mineWhere(auth),
        COUNTED,
        eq(s.orderItems.isBonus, true),
        gte(s.orders.createdAt, monthStart),
      ),
    );
  return {
    today: row?.today ?? 0,
    month: row?.month ?? 0,
    monthOrders: row?.monthOrders ?? 0,
    monthValue: row?.monthValue ?? 0,
    todayValue: row?.todayValue ?? 0,
  };
}

/** GET /agent/home (docs/13 §2). */
export async function agentHome(
  db: Db,
  auth: AuthContext,
  near: { lat: number; lng: number } | undefined,
  now = new Date(),
): Promise<AgentHome> {
  const [today, yesterday, active, [activeCount], nearby, week, extra, bonus] = await Promise.all([
    periodTotals(db, auth, tashkentDayStart(now), tashkentDayStart(now, 1)),
    periodTotals(db, auth, tashkentDayStart(now, -1), tashkentDayStart(now)),
    orderSummaries(db, and(mineWhere(auth), ACTIVE), { limit: 5 }),
    db
      .select({ n: count() })
      .from(s.orders)
      .where(and(mineWhere(auth), ACTIVE)),
    near
      ? listShops(db, auth, { near, sort: 'near', page: 1, limit: 3 })
      : Promise.resolve({ items: [] }),
    agentStats(db, auth, 'week', now),
    weekExtras(db, auth, now),
    bonusTotals(db, auth, now),
  ]);
  return {
    today,
    yesterday,
    active,
    activeCount: activeCount?.n ?? 0,
    nearby: nearby.items,
    week: week.days.map((d) => d.amount),
    days: week.days.map((d) => ({
      date: d.date,
      orders: d.orders,
      amount: d.amount,
      newShops: extra.shops.get(d.date) ?? 0,
      delivered: extra.delivered.get(d.date) ?? 0,
    })),
    bonus,
  };
}

/** GET /agent/orders (docs/13 §8). */
export async function agentOrders(
  db: Db,
  auth: AuthContext,
  f: {
    tab: AgentOrderTab;
    shopId?: string | undefined;
    status?: OrderStatus | undefined;
    page: number;
    limit: number;
  },
  now = new Date(),
): Promise<OrderList> {
  let shopFilter;
  if (f.shopId) {
    const [shop] = await db
      .select({ id: s.shops.id })
      .from(s.shops)
      .where(eq(s.shops.publicId, f.shopId))
      .limit(1);
    if (!shop) return { items: [], total: 0, page: f.page };
    shopFilter = eq(s.orders.shopId, shop.id);
  }
  const where = and(
    mineWhere(auth),
    f.tab === 'today' ? gte(s.orders.createdAt, tashkentDayStart(now)) : undefined,
    f.tab === 'active' ? ACTIVE : undefined,
    shopFilter,
    f.status ? eq(s.orders.status, f.status) : undefined,
  );
  const [items, [total]] = await Promise.all([
    orderSummaries(db, where, { limit: f.limit, offset: (f.page - 1) * f.limit }),
    db.select({ n: count() }).from(s.orders).where(where),
  ]);
  return { items, total: total?.n ?? 0, page: f.page };
}

const PERIOD_DAYS: Record<StatsPeriod, number> = { day: 1, week: 7, month: 30 };

/** GET /agent/stats?period= (docs/13 §10). */
export async function agentStats(
  db: Db,
  auth: AuthContext,
  period: StatsPeriod,
  now = new Date(),
): Promise<AgentStats> {
  const days = PERIOD_DAYS[period];
  const from = tashkentDayStart(now, -(days - 1));
  const to = tashkentDayStart(now, 1);
  const dayExpr = sql<string>`DATE_FORMAT(DATE_ADD(${s.orders.createdAt}, INTERVAL 5 HOUR), '%Y-%m-%d')`;
  const [totals, rows] = await Promise.all([
    periodTotals(db, auth, from, to),
    db
      .select({ date: dayExpr, n: count(), amount: sum(s.orders.total) })
      .from(s.orders)
      .where(
        and(mineWhere(auth), COUNTED, gte(s.orders.createdAt, from), lt(s.orders.createdAt, to)),
      )
      .groupBy(dayExpr),
  ]);
  const byDay = new Map(rows.map((r) => [r.date, r]));
  const start = tashkentDate(from);
  return {
    period,
    from: toIsoDay(start),
    to: toIsoDay(tashkentDate(now)),
    ...totals,
    days: Array.from({ length: days }, (_, i) => {
      const date = toIsoDay(addDays(start, i));
      const r = byDay.get(date);
      return { date, orders: r?.n ?? 0, amount: Number(r?.amount ?? 0) };
    }),
  };
}

/** GET /shops/:id/frequent-products — "Oldingi buyurtmalar" chipi va "Takrorlash" (docs/13 §2, §3). */
export async function frequentProducts(
  db: Db,
  auth: AuthContext,
  shopPublicId: string,
  now = new Date(),
): Promise<FrequentProducts> {
  const [shop] = await db
    .select({ id: s.shops.id })
    .from(s.shops)
    .where(
      and(
        eq(s.shops.publicId, shopPublicId),
        isNull(s.shops.deletedAt),
        shopScope(auth, await agentCanSeeAllShops(db)),
      ),
    )
    .limit(1);
  if (!shop) throw AppError.notFound('Magazin topilmadi');
  const since = new Date(now.getTime() - 90 * 86_400_000);
  const valid = and(eq(s.orders.shopId, shop.id), COUNTED, isNull(s.orders.deletedAt));
  const qty = sum(s.orderItems.qtyPacks);
  const [top, [last]] = await Promise.all([
    db
      .select({ productId: s.products.publicId, qty })
      .from(s.orderItems)
      .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
      .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
      .where(and(valid, gte(s.orders.createdAt, since), eq(s.orderItems.isBonus, false)))
      .groupBy(s.products.publicId)
      .orderBy(desc(qty))
      .limit(12),
    db
      .select({ id: s.orders.id, number: s.orders.number, createdAt: s.orders.createdAt })
      .from(s.orders)
      .where(valid)
      .orderBy(desc(s.orders.createdAt))
      .limit(1),
  ]);
  let lastOrder: FrequentProducts['lastOrder'] = null;
  if (last) {
    const items = await db
      .select({
        productId: s.products.publicId,
        qtyPacks: s.orderItems.qtyPacks,
        qtyLoose: s.orderItems.qtyLoose,
      })
      .from(s.orderItems)
      .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
      .where(and(eq(s.orderItems.orderId, last.id), eq(s.orderItems.isBonus, false)));
    lastOrder = { number: last.number, createdAt: last.createdAt.toISOString(), items };
  }
  return { productIds: top.map((t) => t.productId), lastOrder };
}

/** GET /sync?since= — offline kesh (docs/13 §9). */
export async function sync(
  db: Db,
  auth: AuthContext,
  since: Date | undefined,
  now = new Date(),
): Promise<SyncResponse> {
  const [shops, orders, config] = await Promise.all([
    syncShops(db, auth, since, now),
    orderSummaries(db, and(mineWhere(auth), since ? gt(s.orders.updatedAt, since) : ACTIVE), {
      limit: 200,
      order: 'updated',
    }),
    agentConfig(db),
  ]);
  return {
    shops: shops.items,
    removedShops: shops.removed,
    orders,
    config,
    serverTime: shops.serverTime,
  };
}
