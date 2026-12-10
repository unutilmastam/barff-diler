/**
 * To'lovlar (B17, docs/10 §A2): qabul qilish (FIFO yoki qo'lda taqsimlash), storno,
 * jurnal, magazin qarzi. O'chirish yo'q — faqat teskari yozuv.
 */
import {
  RECEIVE_LEDGER_TYPE,
  allocateFifo,
  checkManualAllocation,
  debtOf,
  formatMoney,
  type Allocation,
  type Payment,
  type ReceiveMethod,
  type ShopDebt,
  type paymentInputSchema,
  type paymentListQuerySchema,
} from '@barff/shared';
import { and, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { z } from 'zod';
import type { Db, DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import type { AuthContext } from '../../plugins/auth';
import { logActivity } from '../activity/log';
import { notifyUsers } from '../notify/hub';
import { applyToOrder, moveCash, openOrders, resolveRange } from './common';

const PAYMENT_TYPES = ['PAYMENT_CASH', 'PAYMENT_TRANSFER', 'PAYMENT_ONLINE'] as const;
type PaymentType = (typeof PAYMENT_TYPES)[number];

const METHOD_OF: Record<PaymentType, ReceiveMethod> = {
  PAYMENT_CASH: 'CASH',
  PAYMENT_TRANSFER: 'TRANSFER',
  PAYMENT_ONLINE: 'ONLINE',
};

function isPaymentType(t: string): t is PaymentType {
  return (PAYMENT_TYPES as readonly string[]).includes(t);
}

export async function shopByPublicId(db: DbExecutor, publicId: string, lock = false) {
  const q = db
    .select()
    .from(s.shops)
    .where(and(eq(s.shops.publicId, publicId), isNull(s.shops.deletedAt)));
  const [shop] = lock ? await q.for('update') : await q;
  if (!shop) throw AppError.notFound('Magazin topilmadi');
  return shop;
}

/** Magazin qarzi va ochiq buyurtmalari (to'lov oynasi uchun). */
export async function shopDebt(db: Db, shopPublicId: string): Promise<ShopDebt> {
  const shop = await shopByPublicId(db, shopPublicId);
  const open = await openOrders(db, shop.id);
  return {
    shopId: shop.publicId,
    shopName: shop.name,
    debt: debtOf(shop.balance),
    advance: Math.max(shop.balance, 0),
    creditLimit: shop.creditLimit,
    creditBlocked: shop.creditBlocked,
    openOrders: open.map((o) => ({
      id: o.orderId,
      number: o.number,
      deliveredAt: o.deliveredAt?.toISOString() ?? null,
      total: o.total,
      paid: o.paid,
      due: o.due,
    })),
  };
}

/** Magazin agentlari (bildirishnoma uchun): biriktirilgan yoki qo'shgan AGENT. */
export async function shopAgents(
  db: DbExecutor,
  shop: { assignedAgentId: number | null; createdBy: number | null },
): Promise<number[]> {
  const ids = [shop.assignedAgentId, shop.createdBy].filter((x): x is number => x !== null);
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: s.users.id })
    .from(s.users)
    .where(
      and(
        inArray(s.users.id, ids),
        eq(s.users.role, 'AGENT'),
        eq(s.users.isActive, true),
        isNull(s.users.deletedAt),
      ),
    );
  return rows.map((r) => r.id);
}

const creator = alias(s.users, 'pay_creator');
const reversal = alias(s.ledgerEntries, 'pay_reversal');

async function loadPayments(db: DbExecutor, where: ReturnType<typeof and>, limit: number) {
  const rows = await db
    .select({
      e: s.ledgerEntries,
      shopId: s.shops.publicId,
      shopName: s.shops.name,
      accountName: s.cashAccounts.name,
      createdByName: creator.fullName,
      orderNumber: s.orders.number,
      reverseReason: reversal.note,
    })
    .from(s.ledgerEntries)
    .innerJoin(s.shops, eq(s.shops.id, s.ledgerEntries.shopId))
    .leftJoin(s.cashAccounts, eq(s.cashAccounts.id, s.ledgerEntries.cashAccountId))
    .leftJoin(creator, eq(creator.id, s.ledgerEntries.createdBy))
    .leftJoin(s.orders, eq(s.orders.id, s.ledgerEntries.orderId))
    .leftJoin(reversal, eq(reversal.reversalOfId, s.ledgerEntries.id))
    .where(where)
    .orderBy(desc(s.ledgerEntries.id))
    .limit(limit);
  if (rows.length === 0) return [];
  const allocs = await db
    .select({ ledgerEntryId: s.paymentAllocations.ledgerEntryId, number: s.orders.number })
    .from(s.paymentAllocations)
    .innerJoin(s.orders, eq(s.orders.id, s.paymentAllocations.orderId))
    .where(
      and(
        inArray(
          s.paymentAllocations.ledgerEntryId,
          rows.map((r) => r.e.id),
        ),
        sql`${s.paymentAllocations.amount} > 0`,
      ),
    );
  const byEntry = new Map<number, string[]>();
  for (const a of allocs) {
    const list = byEntry.get(a.ledgerEntryId) ?? [];
    list.push(a.number);
    byEntry.set(a.ledgerEntryId, list);
  }
  return rows.map((r): Payment => ({
    id: r.e.id,
    shopId: r.shopId,
    shopName: r.shopName,
    amount: r.e.amount,
    method: isPaymentType(r.e.type) ? METHOD_OF[r.e.type] : 'CASH',
    accountName: r.accountName,
    orders: byEntry.get(r.e.id) ?? (r.orderNumber ? [r.orderNumber] : []),
    note: r.e.note,
    createdByName: r.createdByName,
    createdAt: r.e.createdAt.toISOString(),
    viaCourier: r.e.cashAccountId === null,
    reversed: r.e.reversedAt !== null,
    reverseReason: r.reverseReason?.replace(/^Storno: /, '') ?? null,
  }));
}

export async function listPayments(
  db: Db,
  q: z.output<typeof paymentListQuerySchema>,
): Promise<{ items: Payment[]; nextBefore: number | null; total: number }> {
  const r = resolveRange(q);
  const conds = [
    inArray(s.ledgerEntries.type, [...PAYMENT_TYPES]),
    gte(s.ledgerEntries.createdAt, r.start),
    lt(s.ledgerEntries.createdAt, r.end),
  ];
  if (q.shopId) conds.push(eq(s.shops.publicId, q.shopId));
  const [tot] = await db
    .select({
      n: sql<string>`COALESCE(SUM(CASE WHEN ${s.ledgerEntries.reversedAt} IS NULL THEN ${s.ledgerEntries.amount} ELSE 0 END), 0)`,
    })
    .from(s.ledgerEntries)
    .innerJoin(s.shops, eq(s.shops.id, s.ledgerEntries.shopId))
    .where(and(...conds));
  if (q.before) conds.push(lt(s.ledgerEntries.id, q.before));
  const items = await loadPayments(db, and(...conds), q.limit + 1);
  const more = items.length > q.limit;
  const page = more ? items.slice(0, q.limit) : items;
  return {
    items: page,
    nextBefore: more ? (page[page.length - 1]?.id ?? null) : null,
    total: Number(tot?.n ?? 0),
  };
}

export async function paymentById(db: DbExecutor, id: number): Promise<Payment> {
  const [p] = await loadPayments(
    db,
    and(eq(s.ledgerEntries.id, id), inArray(s.ledgerEntries.type, [...PAYMENT_TYPES])),
    1,
  );
  if (!p) throw AppError.notFound('To‘lov topilmadi');
  return p;
}

const ALLOC_ERRORS = {
  UNKNOWN_ORDER: 'Buyurtma ochiq emas yoki boshqa magazinniki',
  OVER_DUE: 'Buyurtma qoldig‘idan ko‘p taqsimlandi',
  OVER_AMOUNT: 'Taqsimlangan summa to‘lovdan ko‘p',
  DUPLICATE: 'Bitta buyurtma ikki marta tanlangan',
} as const;

/** To'lov qabul qilish: jurnal + kassa + taqsimlash + magazin balansi — bitta tranzaksiya. */
export async function receivePayment(
  db: Db,
  auth: AuthContext,
  input: z.output<typeof paymentInputSchema>,
): Promise<{ payment: Payment; debt: number; advance: number }> {
  const result = await db.transaction(async (tx) => {
    const shop = await shopByPublicId(tx, input.shopId, true);
    const open = await openOrders(tx, shop.id);
    let allocations: Allocation[];
    if (input.allocation.mode === 'FIFO') {
      allocations = allocateFifo(open, input.amount).allocations;
    } else {
      const err = checkManualAllocation(open, input.allocation.items, input.amount);
      if (err) throw AppError.badRequest(ALLOC_ERRORS[err]);
      allocations = input.allocation.items;
    }
    const [res] = await tx.insert(s.ledgerEntries).values({
      shopId: shop.id,
      type: RECEIVE_LEDGER_TYPE[input.method],
      amount: input.amount,
      note: input.note ?? null,
      cashAccountId: input.accountId,
      createdBy: auth.userId,
    });
    const entryId = res.insertId;
    await moveCash(tx, {
      accountId: input.accountId,
      type: 'IN_PAYMENT',
      amount: input.amount,
      userId: auth.userId,
      ledgerEntryId: entryId,
      note: shop.name,
    });
    const idOf = new Map(open.map((o) => [o.orderId, o.id]));
    for (const a of allocations) {
      const orderId = idOf.get(a.orderId);
      if (orderId === undefined) continue;
      await tx
        .insert(s.paymentAllocations)
        .values({ ledgerEntryId: entryId, orderId, amount: a.amount });
      await applyToOrder(tx, orderId, a.amount);
    }
    await tx
      .update(s.shops)
      .set({ balance: sql`${s.shops.balance} + ${input.amount}` })
      .where(eq(s.shops.id, shop.id));
    const balance = shop.balance + input.amount;
    await logActivity(tx, auth, {
      action: 'PAYMENT_RECEIVED',
      entity: 'shop',
      entityId: shop.publicId,
      summary: `${shop.name} — to'lov ${formatMoney(input.amount)}`,
      amount: input.amount,
    });
    const agents = await shopAgents(tx, shop);
    await notifyUsers(
      tx,
      agents,
      'PAYMENT_RECEIVED',
      {
        title: `${shop.name}: ${formatMoney(input.amount)} qabul qilindi`,
        body:
          balance < 0
            ? `Qarz: ${formatMoney(-balance)}`
            : balance > 0
              ? `Avans: ${formatMoney(balance)}`
              : 'Qarz yo‘q',
      },
      true,
    );
    return { entryId, balance };
  });
  return {
    payment: await paymentById(db, result.entryId),
    debt: debtOf(result.balance),
    advance: Math.max(result.balance, 0),
  };
}

/** Storno (docs/10 §A2): teskari yozuv, kassadan chiqim, taqsimlash bekor; sabab majburiy. */
export async function reversePayment(
  db: Db,
  auth: AuthContext,
  id: number,
  reason: string,
  ip: string,
): Promise<Payment> {
  await db.transaction(async (tx) => {
    const [entry] = await tx
      .select()
      .from(s.ledgerEntries)
      .where(eq(s.ledgerEntries.id, id))
      .for('update');
    if (!entry || !isPaymentType(entry.type)) throw AppError.notFound('To‘lov topilmadi');
    if (entry.reversedAt) throw AppError.conflict('To‘lov allaqachon storno qilingan');
    if (entry.cashAccountId === null) {
      throw AppError.conflict(
        'Kuryer yetkazishda olgan naqd storno qilinmaydi — buyurtma orqali tuzating',
      );
    }
    const [shop] = await tx
      .select()
      .from(s.shops)
      .where(eq(s.shops.id, entry.shopId))
      .for('update');
    if (!shop) throw AppError.notFound('Magazin topilmadi');
    const [res] = await tx.insert(s.ledgerEntries).values({
      shopId: entry.shopId,
      type: 'REVERSAL',
      amount: -entry.amount,
      note: `Storno: ${reason}`,
      cashAccountId: entry.cashAccountId,
      reversalOfId: entry.id,
      createdBy: auth.userId,
    });
    await moveCash(tx, {
      accountId: entry.cashAccountId,
      type: 'REVERSAL',
      amount: -entry.amount,
      userId: auth.userId,
      ledgerEntryId: res.insertId,
      note: `Storno: ${shop.name}`,
    });
    const allocs = await tx
      .select()
      .from(s.paymentAllocations)
      .where(eq(s.paymentAllocations.ledgerEntryId, entry.id));
    for (const a of allocs) {
      await tx.insert(s.paymentAllocations).values({
        ledgerEntryId: res.insertId,
        orderId: a.orderId,
        amount: -a.amount,
      });
      await applyToOrder(tx, a.orderId, -a.amount);
    }
    await tx
      .update(s.shops)
      .set({ balance: sql`${s.shops.balance} - ${entry.amount}` })
      .where(eq(s.shops.id, shop.id));
    await tx
      .update(s.ledgerEntries)
      .set({ reversedAt: new Date() })
      .where(eq(s.ledgerEntries.id, entry.id));
    await tx.insert(s.auditLogs).values({
      userId: auth.userId,
      action: 'payment.reverse',
      entity: 'ledger_entry',
      entityId: String(entry.id),
      before: { amount: entry.amount, shop: shop.publicId },
      after: { reason },
      ip: ip.slice(0, 45),
    });
  });
  return paymentById(db, id);
}

export const PAYMENT_LEDGER_TYPES = PAYMENT_TYPES;
