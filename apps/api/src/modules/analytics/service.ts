import {
  ANALYTICS_PERIOD_DAYS,
  ANALYTICS_TOP,
  addDays,
  tashkentDate,
  toIsoDay,
  type Analytics,
  type AnalyticsPeriod,
} from '@barff/shared';
import {
  and,
  count,
  countDistinct,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  max,
  notInArray,
  sql,
  sum,
  type SQL,
} from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { imageUrl } from '../../lib/files';
import type { AuthContext } from '../../plugins/auth';

/** B80: Analitika — agent faqat o'z buyurtmalarini, rahbariyat hammasini ko'radi. */

const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;
const COUNTED = notInArray(s.orders.status, ['CANCELLED', 'REJECTED']);
const num = (v: unknown) => Number(v ?? 0);

function dayStart(now: Date, offsetDays: number): Date {
  const d = addDays(tashkentDate(now), offsetDays);
  return new Date(Date.UTC(d.y, d.m - 1, d.d) - TASHKENT_OFFSET_MS);
}

function scopeOf(auth: AuthContext): SQL | undefined {
  return auth.role === 'AGENT' ? eq(s.orders.agentId, auth.userId) : undefined;
}

export async function analytics(
  db: Db,
  auth: AuthContext,
  period: AnalyticsPeriod,
  now = new Date(),
): Promise<Analytics> {
  const days = ANALYTICS_PERIOD_DAYS[period];
  const from = dayStart(now, -(days - 1));
  const to = dayStart(now, 1);
  const prevFrom = dayStart(now, -(2 * days - 1));
  const base = and(isNull(s.orders.deletedAt), scopeOf(auth));
  const inRange = and(base, COUNTED, gte(s.orders.createdAt, from), lt(s.orders.createdAt, to));
  const dayExpr = sql<string>`DATE_FORMAT(DATE_ADD(${s.orders.createdAt}, INTERVAL 5 HOUR), '%Y-%m-%d')`;
  const packs = sum(s.orderItems.qtyPacks);
  const amount = sum(s.orders.total);
  const isStaff = auth.role !== 'AGENT';

  const [
    [totals],
    [prev],
    [items],
    [delivered],
    [outstanding],
    [cancelled],
    dayRows,
    productRows,
    shopRows,
    agentRows,
  ] = await Promise.all([
    db
      .select({
        n: count(),
        amount,
        subtotal: sum(s.orders.subtotal),
        discount: sum(s.orders.discount),
        paid: sum(s.orders.paidAmount),
        shops: countDistinct(s.orders.shopId),
      })
      .from(s.orders)
      .where(inRange),
    db
      .select({ amount })
      .from(s.orders)
      .where(and(base, COUNTED, gte(s.orders.createdAt, prevFrom), lt(s.orders.createdAt, from))),
    db
      .select({
        packs: sql<string>`SUM(CASE WHEN ${s.orderItems.isBonus} = false THEN ${s.orderItems.qtyPacks} ELSE 0 END)`,
        bonus: sql<string>`SUM(CASE WHEN ${s.orderItems.isBonus} = true THEN ${s.orderItems.qtyPacks} ELSE 0 END)`,
      })
      .from(s.orderItems)
      .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
      .where(inRange),
    db
      .select({ amount })
      .from(s.orders)
      .where(
        and(
          base,
          eq(s.orders.status, 'DELIVERED'),
          gte(s.orders.deliveredAt, from),
          lt(s.orders.deliveredAt, to),
        ),
      ),
    db
      .select({ debt: sql<string>`SUM(${s.orders.total} - ${s.orders.paidAmount})` })
      .from(s.orders)
      .where(and(base, eq(s.orders.status, 'DELIVERED'), gt(s.orders.total, s.orders.paidAmount))),
    db
      .select({ n: count() })
      .from(s.orders)
      .where(
        and(
          base,
          inArray(s.orders.status, ['CANCELLED', 'REJECTED']),
          gte(s.orders.createdAt, from),
          lt(s.orders.createdAt, to),
        ),
      ),
    db.select({ date: dayExpr, n: count(), amount }).from(s.orders).where(inRange).groupBy(dayExpr),
    db
      .select({
        id: s.products.publicId,
        uz: s.products.nameUz,
        uzCyrl: s.products.nameUzCyrl,
        ru: s.products.nameRu,
        image: s.products.imageUrl,
        flavor: s.products.flavor,
        volumeMl: s.products.volumeMl,
        measureUnit: s.products.measureUnit,
        packs,
        amount: sum(s.orderItems.lineTotal),
      })
      .from(s.orderItems)
      .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
      .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
      .where(and(inRange, eq(s.orderItems.isBonus, false)))
      .groupBy(s.products.id)
      .orderBy(desc(packs))
      .limit(ANALYTICS_TOP),
    db
      .select({
        id: s.shops.publicId,
        name: s.shops.name,
        n: count(),
        amount,
        lastAt: max(s.orders.createdAt),
      })
      .from(s.orders)
      .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
      .where(inRange)
      .groupBy(s.shops.id)
      .orderBy(desc(amount))
      .limit(ANALYTICS_TOP),
    isStaff
      ? db
          .select({ id: s.users.publicId, name: s.users.fullName, n: count(), amount })
          .from(s.orders)
          .innerJoin(s.users, eq(s.users.id, s.orders.agentId))
          .where(inRange)
          .groupBy(s.users.id)
          .orderBy(desc(amount))
          .limit(ANALYTICS_TOP)
      : Promise.resolve([]),
  ]);

  const orders = totals?.n ?? 0;
  const total = num(totals?.amount);
  const byDay = new Map(dayRows.map((r) => [r.date, r]));
  const start = tashkentDate(from);
  return {
    period,
    from: toIsoDay(start),
    to: toIsoDay(tashkentDate(now)),
    sales: {
      orders,
      amount: total,
      subtotal: num(totals?.subtotal),
      discount: num(totals?.discount),
      avgOrder: orders > 0 ? Math.round(total / orders) : 0,
      packs: num(items?.packs),
      bonusPacks: num(items?.bonus),
      shops: totals?.shops ?? 0,
      prevAmount: num(prev?.amount),
    },
    money: {
      delivered: num(delivered?.amount),
      collected: num(totals?.paid),
      outstanding: Math.max(0, num(outstanding?.debt)),
      cancelled: cancelled?.n ?? 0,
    },
    days: Array.from({ length: days }, (_, i) => {
      const date = toIsoDay(addDays(start, i));
      const r = byDay.get(date);
      return { date, orders: r?.n ?? 0, amount: num(r?.amount) };
    }),
    products: productRows.map((p) => ({
      id: p.id,
      name: { uz: p.uz, uzCyrl: p.uzCyrl, ru: p.ru },
      imageUrl: imageUrl(p.image),
      flavor: p.flavor,
      volumeMl: p.volumeMl,
      measureUnit: p.measureUnit,
      packs: num(p.packs),
      amount: num(p.amount),
    })),
    shops: shopRows.map((r) => ({
      id: r.id,
      name: r.name,
      orders: r.n,
      amount: num(r.amount),
      lastAt: r.lastAt ? r.lastAt.toISOString() : null,
    })),
    agents: agentRows.map((r) => ({ id: r.id, name: r.name, orders: r.n, amount: num(r.amount) })),
  };
}
