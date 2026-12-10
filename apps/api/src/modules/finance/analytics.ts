/**
 * Moliya tahlili (B17, docs/10 §A1, §A3, §A6, §A7): umumiy ko'rsatkichlar, qarzdorlar,
 * foyda, akt-sverka va Diler uchun magazin moliyasi.
 */
import {
  AGING_BUCKETS,
  RECEIVE_METHODS,
  agingBucket,
  buildReconciliationRows,
  debtOf,
  formatMoney,
  type AgingBucket,
  type Debtor,
  type FinanceOverview,
  type LedgerEntryType,
  type Profit,
  type ReceiveMethod,
  type Reconciliation,
  type ShopFinance,
  type debtorLimitInputSchema,
  type debtorQuerySchema,
} from '@barff/shared';
import { and, asc, desc, eq, gt, gte, inArray, isNull, like, lt, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db, DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import type { AuthContext } from '../../plugins/auth';
import { notifyUsers } from '../notify/hub';
import { courierHolding } from './cash';
import { daysBetween, financeSettings, resolveRange, tashkentDaySql } from './common';
import { shopAgents, shopByPublicId } from './payments';

const DAY_MS = 86_400_000;
const PAYMENT_TYPES = ['PAYMENT_CASH', 'PAYMENT_TRANSFER', 'PAYMENT_ONLINE'] as const;
const PAID_TYPES = [...PAYMENT_TYPES, 'REVERSAL'] as const;
const METHOD_OF: Record<(typeof PAYMENT_TYPES)[number], ReceiveMethod> = {
  PAYMENT_CASH: 'CASH',
  PAYMENT_TRANSFER: 'TRANSFER',
  PAYMENT_ONLINE: 'ONLINE',
};

const delivered = and(eq(s.orders.status, 'DELIVERED'), isNull(s.orders.deletedAt));
const openOrder = and(delivered, gt(s.orders.total, s.orders.paidAmount));

interface RangeQ {
  from?: string | undefined;
  to?: string | undefined;
}

/* ------------------------------------------------------------------ foyda */

export async function profit(db: DbExecutor, q: RangeQ): Promise<Profit> {
  const r = resolveRange(q);
  const inRange = and(
    delivered,
    gte(s.orders.deliveredAt, r.start),
    lt(s.orders.deliveredAt, r.end),
  );
  const [totals] = await db
    .select({
      revenue: sql<string>`COALESCE(SUM(${s.orders.total}), 0)`,
      discounts: sql<string>`COALESCE(SUM(${s.orders.discount}), 0)`,
    })
    .from(s.orders)
    .where(inRange);
  const products = await db
    .select({
      productId: s.products.publicId,
      name: s.products.nameUz,
      flavor: s.products.flavor,
      costPrice: s.products.costPrice,
      packs: sql<string>`SUM(COALESCE(${s.orderItems.pickedQty}, ${s.orderItems.qtyPacks}))`,
      revenue: sql<string>`SUM(${s.orderItems.lineTotal})`,
    })
    .from(s.orderItems)
    .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
    .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
    .where(inRange)
    .groupBy(s.products.id)
    .orderBy(desc(sql`SUM(${s.orderItems.lineTotal})`));
  const byProduct = products.map((p) => {
    const packs = Number(p.packs);
    const revenue = Number(p.revenue);
    const cost = p.costPrice === null ? null : p.costPrice * packs;
    return {
      productId: p.productId,
      name: p.name,
      flavor: p.flavor,
      packs,
      revenue,
      cost,
      margin: cost === null ? null : revenue - cost,
    };
  });
  const costMissing = products
    .filter((p) => p.costPrice === null)
    .map((p) => ({ productId: p.productId, name: p.name }));
  const revenue = Number(totals?.revenue ?? 0);
  const discounts = Number(totals?.discounts ?? 0);
  const cost = costMissing.length > 0 ? null : byProduct.reduce((a, p) => a + (p.cost ?? 0), 0);
  const [exp] = await db
    .select({ n: sql<string>`COALESCE(SUM(${s.expenses.amount}), 0)` })
    .from(s.expenses)
    .where(
      and(
        gte(s.expenses.spentAt, r.from),
        sql`${s.expenses.spentAt} <= ${r.to}`,
        isNull(s.expenses.cancelledAt),
      ),
    );
  const expenses = Number(exp?.n ?? 0);
  const gross = cost === null ? null : revenue - cost;
  const agents = await db
    .select({
      agentId: s.users.publicId,
      name: s.users.fullName,
      orders: sql<string>`COUNT(*)`,
      revenue: sql<string>`SUM(${s.orders.total})`,
      paid: sql<string>`SUM(${s.orders.paidAmount})`,
    })
    .from(s.orders)
    .leftJoin(s.users, eq(s.users.id, s.orders.agentId))
    .where(inRange)
    .groupBy(s.orders.agentId)
    .orderBy(desc(sql`SUM(${s.orders.total})`));
  return {
    from: r.from,
    to: r.to,
    revenue,
    discounts,
    cost,
    gross,
    expenses,
    net: gross === null ? null : gross - expenses,
    costMissing,
    byProduct,
    byAgent: agents.map((a) => ({
      agentId: a.agentId,
      name: a.name ?? 'Admin',
      orders: Number(a.orders),
      revenue: Number(a.revenue),
      paid: Number(a.paid),
    })),
  };
}

/* ------------------------------------------------------------------ umumiy */

async function agingRows(db: DbExecutor, now: Date) {
  const rows = await db
    .select({
      shopId: s.orders.shopId,
      deliveredAt: s.orders.deliveredAt,
      due: sql<string>`${s.orders.total} - ${s.orders.paidAmount}`,
    })
    .from(s.orders)
    .where(openOrder);
  return rows.map((r) => ({
    shopId: r.shopId,
    due: Number(r.due),
    days: r.deliveredAt ? Math.floor((now.getTime() - r.deliveredAt.getTime()) / DAY_MS) : 0,
  }));
}

export async function overview(db: Db, q: RangeQ, now = new Date()): Promise<FinanceOverview> {
  const r = resolveRange(q, now);
  const cfg = await financeSettings(db);
  const day = tashkentDaySql(s.orders.deliveredAt);
  const revenueByDay = await db
    .select({ day, n: sql<string>`SUM(${s.orders.total})` })
    .from(s.orders)
    .where(and(delivered, gte(s.orders.deliveredAt, r.start), lt(s.orders.deliveredAt, r.end)))
    .groupBy(day);
  const lday = tashkentDaySql(s.ledgerEntries.createdAt);
  const ledgerByDay = await db
    .select({
      day: lday,
      all: sql<string>`SUM(${s.ledgerEntries.amount})`,
      paid: sql<string>`SUM(CASE WHEN ${inArray(s.ledgerEntries.type, [...PAID_TYPES])} THEN ${s.ledgerEntries.amount} ELSE 0 END)`,
    })
    .from(s.ledgerEntries)
    .where(and(gte(s.ledgerEntries.createdAt, r.start), lt(s.ledgerEntries.createdAt, r.end)))
    .groupBy(lday);
  const [opening] = await db
    .select({ n: sql<string>`COALESCE(SUM(${s.ledgerEntries.amount}), 0)` })
    .from(s.ledgerEntries)
    .where(lt(s.ledgerEntries.createdAt, r.start));
  const rev = new Map(revenueByDay.map((x) => [x.day, Number(x.n)]));
  const led = new Map(
    ledgerByDay.map((x) => [x.day, { all: Number(x.all), paid: Number(x.paid) }]),
  );
  let running = Number(opening?.n ?? 0);
  const series = daysBetween(r.from, r.to).map((date) => {
    const l = led.get(date);
    running += l?.all ?? 0;
    return { date, revenue: rev.get(date) ?? 0, paid: l?.paid ?? 0, receivable: -running };
  });

  const methodRows = await db
    .select({ type: s.ledgerEntries.type, n: sql<string>`SUM(${s.ledgerEntries.amount})` })
    .from(s.ledgerEntries)
    .where(
      and(
        inArray(s.ledgerEntries.type, [...PAYMENT_TYPES]),
        isNull(s.ledgerEntries.reversedAt),
        gte(s.ledgerEntries.createdAt, r.start),
        lt(s.ledgerEntries.createdAt, r.end),
      ),
    )
    .groupBy(s.ledgerEntries.type);
  const methodMap = new Map<ReceiveMethod, number>();
  for (const m of methodRows) {
    if (m.type in METHOD_OF) {
      methodMap.set(METHOD_OF[m.type as keyof typeof METHOD_OF], Number(m.n));
    }
  }

  const aging = await agingRows(db, now);
  const buckets = new Map<AgingBucket, { amount: number; shops: Set<number> }>();
  let overdueDebt = 0;
  for (const a of aging) {
    const b = agingBucket(a.days);
    const cur = buckets.get(b) ?? { amount: 0, shops: new Set<number>() };
    cur.amount += a.due;
    cur.shops.add(a.shopId);
    buckets.set(b, cur);
    if (a.days > cfg.creditTermDays) overdueDebt += a.due;
  }

  const [debt] = await db
    .select({ n: sql<string>`COALESCE(SUM(-${s.shops.balance}), 0)` })
    .from(s.shops)
    .where(and(lt(s.shops.balance, 0), isNull(s.shops.deletedAt)));
  const [cash] = await db
    .select({ n: sql<string>`COALESCE(SUM(${s.cashAccounts.balance}), 0)` })
    .from(s.cashAccounts)
    .where(eq(s.cashAccounts.isActive, true));
  const top = await db
    .select({ shopId: s.shops.publicId, shopName: s.shops.name, balance: s.shops.balance })
    .from(s.shops)
    .where(and(lt(s.shops.balance, 0), isNull(s.shops.deletedAt)))
    .orderBy(asc(s.shops.balance))
    .limit(10);
  const p = await profit(db, r);

  return {
    from: r.from,
    to: r.to,
    kpi: {
      revenue: p.revenue,
      paid: series.reduce((a, x) => a + x.paid, 0),
      debtTotal: Number(debt?.n ?? 0),
      overdueDebt,
      cashOnHand: Number(cash?.n ?? 0),
      courierHolding: await courierHolding(db),
      net: p.net,
    },
    series,
    aging: AGING_BUCKETS.map((bucket) => ({
      bucket,
      amount: buckets.get(bucket)?.amount ?? 0,
      shops: buckets.get(bucket)?.shops.size ?? 0,
    })),
    methods: RECEIVE_METHODS.map((method) => ({ method, amount: methodMap.get(method) ?? 0 })),
    topDebtors: top.map((t) => ({ shopId: t.shopId, shopName: t.shopName, debt: -t.balance })),
  };
}

/* ------------------------------------------------------------------ qarzdorlar */

export async function debtors(
  db: Db,
  q: z.output<typeof debtorQuerySchema>,
  now = new Date(),
): Promise<{ items: Debtor[]; totalDebt: number; overdueDebt: number }> {
  const cfg = await financeSettings(db);
  const conds = [isNull(s.shops.deletedAt)];
  conds.push(
    q.filter === 'blocked'
      ? eq(s.shops.creditBlocked, true)
      : (or(lt(s.shops.balance, 0), eq(s.shops.creditBlocked, true)) ?? lt(s.shops.balance, 0)),
  );
  if (q.q) {
    const term = `%${q.q.replace(/[%_\\]/g, '\\$&')}%`;
    const m = or(
      like(s.shops.name, term),
      like(s.shops.ownerFullName, term),
      like(s.shops.ownerPhone, term),
    );
    if (m) conds.push(m);
  }
  if (q.region) conds.push(eq(s.shops.region, q.region));
  const rows = await db
    .select({ shop: s.shops, agentName: s.users.fullName })
    .from(s.shops)
    .leftJoin(s.users, eq(s.users.id, s.shops.assignedAgentId))
    .where(and(...conds))
    .orderBy(asc(s.shops.balance))
    .limit(1000);
  if (rows.length === 0) return { items: [], totalDebt: 0, overdueDebt: 0 };
  const ids = rows.map((r) => r.shop.id);
  const oldest = await db
    .select({ shopId: s.orders.shopId, at: sql<Date | null>`MIN(${s.orders.deliveredAt})` })
    .from(s.orders)
    .where(and(openOrder, inArray(s.orders.shopId, ids)))
    .groupBy(s.orders.shopId);
  const lastPay = await db
    .select({
      shopId: s.ledgerEntries.shopId,
      at: sql<Date | null>`MAX(${s.ledgerEntries.createdAt})`,
    })
    .from(s.ledgerEntries)
    .where(
      and(
        inArray(s.ledgerEntries.shopId, ids),
        inArray(s.ledgerEntries.type, [...PAYMENT_TYPES]),
        isNull(s.ledgerEntries.reversedAt),
      ),
    )
    .groupBy(s.ledgerEntries.shopId);
  const toDate = (v: Date | string | null | undefined) => (v ? new Date(v) : null);
  const oldMap = new Map(oldest.map((o) => [o.shopId, toDate(o.at)]));
  const payMap = new Map(lastPay.map((o) => [o.shopId, toDate(o.at)]));
  const all = rows.map((r): Debtor => {
    const debt = debtOf(r.shop.balance);
    const at = oldMap.get(r.shop.id) ?? null;
    const days = at ? Math.floor((now.getTime() - at.getTime()) / DAY_MS) : null;
    return {
      shopId: r.shop.publicId,
      shopName: r.shop.name,
      ownerName: r.shop.ownerFullName,
      phone: r.shop.ownerPhone,
      region: r.shop.region,
      district: r.shop.district,
      agentName: r.agentName,
      debt,
      creditLimit: r.shop.creditLimit,
      creditBlocked: r.shop.creditBlocked,
      oldestDueAt: at?.toISOString() ?? null,
      oldestDays: days,
      lastPaymentAt: payMap.get(r.shop.id)?.toISOString() ?? null,
      overdue: days !== null && days > cfg.creditTermDays,
      overLimit: debt > r.shop.creditLimit,
    };
  });
  const items = all.filter((d) =>
    q.filter === 'overdue' ? d.overdue : q.filter === 'overLimit' ? d.overLimit : true,
  );
  return {
    items,
    totalDebt: items.reduce((a, d) => a + d.debt, 0),
    overdueDebt: (await agingRows(db, now))
      .filter((a) => a.days > cfg.creditTermDays && ids.includes(a.shopId))
      .reduce((a, x) => a + x.due, 0),
  };
}

export async function setDebtorLimit(
  db: Db,
  auth: AuthContext,
  shopPublicId: string,
  input: z.output<typeof debtorLimitInputSchema>,
  ip: string,
): Promise<void> {
  const shop = await shopByPublicId(db, shopPublicId);
  if (Object.keys(input).length === 0) return;
  await db.transaction(async (tx) => {
    await tx.update(s.shops).set(input).where(eq(s.shops.id, shop.id));
    await tx.insert(s.auditLogs).values({
      userId: auth.userId,
      action: 'shop.credit',
      entity: 'shop',
      entityId: shop.publicId,
      before: { creditLimit: shop.creditLimit, creditBlocked: shop.creditBlocked },
      after: input,
      ip,
    });
  });
}

/** Eslatma: magazin agentiga (push + Telegram). SMS — SAVOLLAR. */
export async function remindDebtor(db: Db, shopPublicId: string): Promise<{ sent: number }> {
  const shop = await shopByPublicId(db, shopPublicId);
  const debt = debtOf(shop.balance);
  if (debt <= 0) throw AppError.conflict('Bu magazinda qarz yo‘q');
  const agents = await shopAgents(db, shop);
  if (agents.length === 0) throw AppError.conflict('Magazinga agent biriktirilmagan');
  const sent = await notifyUsers(
    db,
    agents,
    'DEBT_REMINDER',
    {
      title: `${shop.name}: qarz ${formatMoney(debt)}`,
      body: 'Magazin egasidan to‘lovni so‘rang',
    },
    true,
  );
  return { sent };
}

/* ------------------------------------------------------------------ akt-sverka */

const KIND_OF = (t: LedgerEntryType): Reconciliation['rows'][number]['kind'] =>
  t === 'ORDER_DEBIT'
    ? 'ORDER'
    : t === 'REVERSAL'
      ? 'REVERSAL'
      : (PAYMENT_TYPES as readonly string[]).includes(t)
        ? 'PAYMENT'
        : 'ADJUSTMENT';

async function ledgerRows(db: DbExecutor, shopId: number, start: Date | null, end: Date | null) {
  const conds = [eq(s.ledgerEntries.shopId, shopId)];
  if (start) conds.push(gte(s.ledgerEntries.createdAt, start));
  if (end) conds.push(lt(s.ledgerEntries.createdAt, end));
  const rows = await db
    .select({
      createdAt: s.ledgerEntries.createdAt,
      type: s.ledgerEntries.type,
      amount: s.ledgerEntries.amount,
      note: s.ledgerEntries.note,
      number: s.orders.number,
    })
    .from(s.ledgerEntries)
    .leftJoin(s.orders, eq(s.orders.id, s.ledgerEntries.orderId))
    .where(and(...conds))
    .orderBy(asc(s.ledgerEntries.createdAt), asc(s.ledgerEntries.id));
  return rows.map((r) => ({
    date: r.createdAt.toISOString(),
    kind: KIND_OF(r.type),
    ref: r.number ? `№ ${r.number}` : (r.note ?? '—'),
    amount: r.amount,
  }));
}

export async function reconciliation(
  db: DbExecutor,
  shopPublicId: string,
  q: { from: string; to: string },
): Promise<Reconciliation> {
  const shop = await shopByPublicId(db, shopPublicId);
  const r = resolveRange(q);
  const [open] = await db
    .select({ n: sql<string>`COALESCE(SUM(${s.ledgerEntries.amount}), 0)` })
    .from(s.ledgerEntries)
    .where(and(eq(s.ledgerEntries.shopId, shop.id), lt(s.ledgerEntries.createdAt, r.start)));
  const opening = Number(open?.n ?? 0);
  const entries = await ledgerRows(db, shop.id, r.start, r.end);
  return {
    shop: {
      id: shop.publicId,
      name: shop.name,
      ownerName: shop.ownerFullName,
      phone: shop.ownerPhone,
    },
    from: r.from,
    to: r.to,
    opening,
    ...buildReconciliationRows(opening, entries),
  };
}

/* ------------------------------------------------------------------ Diler: magazin moliyasi */

export async function shopFinance(db: DbExecutor, shopId: number): Promise<ShopFinance> {
  const [shop] = await db.select().from(s.shops).where(eq(s.shops.id, shopId));
  if (!shop) throw AppError.notFound('Magazin topilmadi');
  const rows = await ledgerRows(db, shop.id, null, null);
  const debt = debtOf(shop.balance);
  return {
    debt,
    advance: Math.max(shop.balance, 0),
    creditLimit: shop.creditLimit,
    available: Math.max(0, shop.creditLimit - debt),
    creditBlocked: shop.creditBlocked,
    rows: rows.slice(-50).reverse(),
  };
}
