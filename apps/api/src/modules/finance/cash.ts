/**
 * Kassa (B17, docs/10 §A4): kassalar, harakatlar, o'tkazma, kuryerdan qabul, Z-hisobot.
 * Har bir harakat `cash_movements` da; qoldiq keshi — o'sha tranzaksiyada.
 */
import {
  formatMoney,
  type CashAccount,
  type CashClosing,
  type CashClosingPreview,
  type CashMovement,
  type CourierCashTrip,
  type cashAccountInputSchema,
  type cashAccountPatchSchema,
  type cashClosingInputSchema,
  type cashMovementQuerySchema,
  type cashTransferInputSchema,
  type handoverInputSchema,
} from '@barff/shared';
import { and, asc, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { z } from 'zod';
import type { Db, DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import type { AuthContext } from '../../plugins/auth';
import { logActivity } from '../activity/log';
import { dayEnd, dayStart, defaultCashAccountId, moveCash, resolveRange } from './common';
import { recordShortage } from './staff-cash';

function toAccount(r: typeof s.cashAccounts.$inferSelect): CashAccount {
  return { id: r.id, name: r.name, type: r.type, isActive: r.isActive, balance: r.balance };
}

export async function listAccounts(db: Db): Promise<CashAccount[]> {
  const rows = await db
    .select()
    .from(s.cashAccounts)
    .orderBy(asc(s.cashAccounts.sortOrder), asc(s.cashAccounts.id));
  return rows.map(toAccount);
}

export async function createAccount(
  db: Db,
  input: z.output<typeof cashAccountInputSchema>,
): Promise<CashAccount> {
  const [max] = await db
    .select({ n: sql<string>`COALESCE(MAX(${s.cashAccounts.sortOrder}), 0)` })
    .from(s.cashAccounts);
  const [res] = await db
    .insert(s.cashAccounts)
    .values({ name: input.name, type: input.type, sortOrder: Number(max?.n ?? 0) + 1 });
  const [row] = await db.select().from(s.cashAccounts).where(eq(s.cashAccounts.id, res.insertId));
  if (!row) throw AppError.notFound('Kassa topilmadi');
  return toAccount(row);
}

export async function patchAccount(
  db: Db,
  id: number,
  input: z.output<typeof cashAccountPatchSchema>,
): Promise<CashAccount> {
  const [row] = await db.select().from(s.cashAccounts).where(eq(s.cashAccounts.id, id));
  if (!row) throw AppError.notFound('Kassa topilmadi');
  if (input.isActive === false && row.balance !== 0) {
    throw AppError.conflict('Qoldig‘i bor kassani yopib bo‘lmaydi — avval o‘tkazing');
  }
  const set: Partial<typeof s.cashAccounts.$inferInsert> = {};
  if (input.name !== undefined) set.name = input.name;
  if (input.isActive !== undefined) set.isActive = input.isActive;
  if (Object.keys(set).length > 0) {
    await db.update(s.cashAccounts).set(set).where(eq(s.cashAccounts.id, id));
  }
  return toAccount({ ...row, ...set });
}

const mover = alias(s.users, 'mv_user');
const mvCourier = alias(s.users, 'mv_courier');

/** Harakat ma'nosi uchun qisqa havola: magazin, xarajat kategoriyasi, kuryer reysi. */
export async function listMovements(
  db: Db,
  q: z.output<typeof cashMovementQuerySchema>,
): Promise<{ items: CashMovement[]; nextBefore: number | null }> {
  const r = resolveRange(q);
  const conds = [gte(s.cashMovements.createdAt, r.start), lt(s.cashMovements.createdAt, r.end)];
  if (q.accountId) conds.push(eq(s.cashMovements.cashAccountId, q.accountId));
  if (q.before) conds.push(lt(s.cashMovements.id, q.before));
  const rows = await db
    .select({
      m: s.cashMovements,
      accountName: s.cashAccounts.name,
      userName: mover.fullName,
      shopName: s.shops.name,
      categoryName: s.expenseCategories.name,
      courierName: mvCourier.fullName,
    })
    .from(s.cashMovements)
    .innerJoin(s.cashAccounts, eq(s.cashAccounts.id, s.cashMovements.cashAccountId))
    .leftJoin(mover, eq(mover.id, s.cashMovements.createdBy))
    .leftJoin(s.ledgerEntries, eq(s.ledgerEntries.id, s.cashMovements.ledgerEntryId))
    .leftJoin(s.shops, eq(s.shops.id, s.ledgerEntries.shopId))
    .leftJoin(s.expenses, eq(s.expenses.id, s.cashMovements.expenseId))
    .leftJoin(s.expenseCategories, eq(s.expenseCategories.id, s.expenses.categoryId))
    .leftJoin(s.deliveryTrips, eq(s.deliveryTrips.id, s.cashMovements.tripId))
    .leftJoin(mvCourier, eq(mvCourier.id, s.deliveryTrips.courierId))
    .where(and(...conds))
    .orderBy(desc(s.cashMovements.id))
    .limit(q.limit + 1);
  const more = rows.length > q.limit;
  const page = more ? rows.slice(0, q.limit) : rows;
  return {
    items: page.map((r) => ({
      id: r.m.id,
      accountId: r.m.cashAccountId,
      accountName: r.accountName,
      type: r.m.type,
      amount: r.m.amount,
      note: r.m.note,
      ref: r.shopName ?? r.categoryName ?? r.courierName ?? null,
      createdByName: r.userName,
      createdAt: r.m.createdAt.toISOString(),
    })),
    nextBefore: more ? (page[page.length - 1]?.m.id ?? null) : null,
  };
}

export async function transfer(
  db: Db,
  auth: AuthContext,
  input: z.output<typeof cashTransferInputSchema>,
): Promise<CashAccount[]> {
  await db.transaction(async (tx) => {
    // Qulf tartibi bir xil (kichik id birinchi) — o'zaro kutish bo'lmasin.
    const [a, b] = [input.fromId, input.toId].sort((x, y) => x - y);
    for (const id of [a, b]) {
      if (id === undefined) continue;
      const [acc] = await tx
        .select({ id: s.cashAccounts.id })
        .from(s.cashAccounts)
        .where(eq(s.cashAccounts.id, id))
        .for('update');
      if (!acc) throw AppError.notFound('Kassa topilmadi');
    }
    const outId = await moveCash(tx, {
      accountId: input.fromId,
      type: 'TRANSFER_OUT',
      amount: -input.amount,
      userId: auth.userId,
      note: input.note ?? null,
    });
    const inId = await moveCash(tx, {
      accountId: input.toId,
      type: 'TRANSFER_IN',
      amount: input.amount,
      userId: auth.userId,
      note: input.note ?? null,
      transferPeerId: outId,
    });
    await tx
      .update(s.cashMovements)
      .set({ transferPeerId: inId })
      .where(eq(s.cashMovements.id, outId));
  });
  return listAccounts(db);
}

/* ------------------------------------------------------------------ kuryerdan qabul */

const tripCourier = alias(s.users, 'trip_courier');

/** Naqdi hali topshirilmagan reyslar (kutilgan summa > 0). */
export async function pendingCourierCash(db: Db): Promise<CourierCashTrip[]> {
  const rows = await db
    .select({
      tripId: s.deliveryTrips.publicId,
      courierName: tripCourier.fullName,
      date: s.deliveryTrips.date,
      orders: sql<string>`COUNT(${s.orders.id})`,
      expected: sql<string>`COALESCE(SUM(${s.orders.cashCollected}), 0)`,
    })
    .from(s.deliveryTrips)
    .innerJoin(tripCourier, eq(tripCourier.id, s.deliveryTrips.courierId))
    .innerJoin(
      s.orders,
      and(eq(s.orders.tripId, s.deliveryTrips.id), eq(s.orders.status, 'DELIVERED')),
    )
    .where(eq(s.deliveryTrips.cashHandedOver, false))
    .groupBy(
      s.deliveryTrips.id,
      s.deliveryTrips.publicId,
      tripCourier.fullName,
      s.deliveryTrips.date,
    )
    .orderBy(asc(s.deliveryTrips.date));
  return rows
    .map((r) => ({
      tripId: r.tripId,
      courierName: r.courierName,
      date: r.date,
      orders: Number(r.orders),
      expected: Number(r.expected),
    }))
    .filter((r) => r.expected > 0);
}

/** Kuryerlar qo'lidagi jami naqd. */
export async function courierHolding(db: DbExecutor): Promise<number> {
  const [row] = await db
    .select({ n: sql<string>`COALESCE(SUM(${s.orders.cashCollected}), 0)` })
    .from(s.orders)
    .leftJoin(s.deliveryTrips, eq(s.deliveryTrips.id, s.orders.tripId))
    .where(
      and(
        eq(s.orders.status, 'DELIVERED'),
        sql`COALESCE(${s.deliveryTrips.cashHandedOver}, FALSE) = FALSE`,
      ),
    );
  return Number(row?.n ?? 0);
}

/**
 * Reys naqdini qabul qilish: kassaga kirim (`IN_COURIER`). Haqiqiy summa kutilgandan farq
 * qilsa — izoh majburiy (docs/10 §A4).
 */
export async function handoverTrip(
  db: Db,
  auth: AuthContext,
  tripPublicId: string,
  input: z.output<typeof handoverInputSchema> = {},
  now = new Date(),
): Promise<{ id: string; cashTotal: number; handedOverAt: string }> {
  return db.transaction(async (tx) => {
    const [trip] = await tx
      .select()
      .from(s.deliveryTrips)
      .where(eq(s.deliveryTrips.publicId, tripPublicId))
      .for('update');
    if (!trip) throw AppError.notFound('Reys topilmadi');
    if (trip.cashHandedOver) throw AppError.conflict('Naqd allaqachon qabul qilingan');
    const [sum] = await tx
      .select({ n: sql<string>`COALESCE(SUM(${s.orders.cashCollected}), 0)` })
      .from(s.orders)
      .where(and(eq(s.orders.tripId, trip.id), eq(s.orders.status, 'DELIVERED')));
    const expected = Number(sum?.n ?? 0);
    const counted = input.counted ?? expected;
    if (counted !== expected && !input.note) {
      throw AppError.badRequest(
        `Kutilgan ${formatMoney(expected)}, qabul ${formatMoney(counted)} — farq sababini yozing`,
      );
    }
    if (counted > 0) {
      const accountId = input.accountId ?? (await defaultCashAccountId(tx));
      await moveCash(tx, {
        accountId,
        type: 'IN_COURIER',
        amount: counted,
        userId: auth.userId,
        tripId: trip.id,
        note: input.note ?? null,
      });
    }
    await tx
      .update(s.deliveryTrips)
      .set({
        cashHandedOver: true,
        handedOverAt: now,
        cashTotal: expected,
        cashCounted: counted,
        handoverNote: input.note ?? null,
        handedOverBy: auth.userId,
      })
      .where(eq(s.deliveryTrips.id, trip.id));
    // B64: kam topshirilgan summa — kuryerning xodim qarziga (izoh bilan).
    await recordShortage(tx, auth, {
      userId: trip.courierId,
      amount: expected - counted,
      tripId: trip.id,
      note: `${trip.date} reys: kutilgan ${formatMoney(expected)}, berildi ${formatMoney(counted)}${input.note ? ` · ${input.note}` : ''}`,
    });
    await logActivity(tx, auth, {
      action: 'PAYMENT_RECEIVED',
      entity: 'trip',
      entityId: trip.publicId,
      summary:
        counted === expected
          ? 'Reys naqdi kuryerdan qabul qilindi'
          : counted < expected
            ? `Reys naqdi qabul qilindi, ${formatMoney(expected - counted)} kuryer qarziga yozildi`
            : `Reys naqdi qabul qilindi (farq ${formatMoney(counted - expected)})`,
      amount: counted,
    });
    return { id: trip.publicId, cashTotal: counted, handedOverAt: now.toISOString() };
  });
}

/* ------------------------------------------------------------------ Z-hisobot */

async function dayTotals(db: DbExecutor, accountId: number, date: string) {
  const start = dayStart(date);
  const end = dayEnd(date);
  const [before] = await db
    .select({ n: sql<string>`COALESCE(SUM(${s.cashMovements.amount}), 0)` })
    .from(s.cashMovements)
    .where(and(eq(s.cashMovements.cashAccountId, accountId), lt(s.cashMovements.createdAt, start)));
  const [day] = await db
    .select({
      inn: sql<string>`COALESCE(SUM(CASE WHEN ${s.cashMovements.amount} > 0 THEN ${s.cashMovements.amount} ELSE 0 END), 0)`,
      out: sql<string>`COALESCE(SUM(CASE WHEN ${s.cashMovements.amount} < 0 THEN -${s.cashMovements.amount} ELSE 0 END), 0)`,
    })
    .from(s.cashMovements)
    .where(
      and(
        eq(s.cashMovements.cashAccountId, accountId),
        gte(s.cashMovements.createdAt, start),
        lt(s.cashMovements.createdAt, end),
      ),
    );
  const opening = Number(before?.n ?? 0);
  const totalIn = Number(day?.inn ?? 0);
  const totalOut = Number(day?.out ?? 0);
  return { opening, totalIn, totalOut, closing: opening + totalIn - totalOut };
}

export async function closingPreview(
  db: Db,
  accountId: number,
  date: string,
): Promise<CashClosingPreview> {
  const t = await dayTotals(db, accountId, date);
  const [done] = await db
    .select({ id: s.cashClosings.id })
    .from(s.cashClosings)
    .where(and(eq(s.cashClosings.cashAccountId, accountId), eq(s.cashClosings.date, date)));
  return { accountId, date, ...t, closed: done !== undefined };
}

const closer = alias(s.users, 'closer');

export async function listClosings(db: Db, accountId?: number): Promise<CashClosing[]> {
  const rows = await db
    .select({ c: s.cashClosings, accountName: s.cashAccounts.name, by: closer.fullName })
    .from(s.cashClosings)
    .innerJoin(s.cashAccounts, eq(s.cashAccounts.id, s.cashClosings.cashAccountId))
    .leftJoin(closer, eq(closer.id, s.cashClosings.closedBy))
    .where(accountId ? eq(s.cashClosings.cashAccountId, accountId) : undefined)
    .orderBy(desc(s.cashClosings.date), desc(s.cashClosings.id))
    .limit(60);
  return rows.map((r) => ({
    id: r.c.id,
    accountId: r.c.cashAccountId,
    accountName: r.accountName,
    date: r.c.date,
    opening: r.c.opening,
    totalIn: r.c.totalIn,
    totalOut: r.c.totalOut,
    closing: r.c.closing,
    counted: r.c.counted,
    diff: r.c.diff,
    note: r.c.note,
    closedByName: r.by,
    createdAt: r.c.createdAt.toISOString(),
    closed: true,
  }));
}

/** Kunni yopish: hisob-kitob qayd etiladi; farq bo'lsa izoh majburiy. Bir kun — bir marta. */
export async function closeDay(
  db: Db,
  auth: AuthContext,
  input: z.output<typeof cashClosingInputSchema>,
  now = new Date(),
): Promise<CashClosing> {
  if (dayStart(input.date).getTime() > now.getTime()) {
    throw AppError.badRequest('Kelajakdagi kunni yopib bo‘lmaydi');
  }
  const t = await dayTotals(db, input.accountId, input.date);
  const diff = input.counted - t.closing;
  if (diff !== 0 && !input.note) {
    throw AppError.badRequest(`Farq ${formatMoney(diff)} — sababini yozing`);
  }
  try {
    await db.insert(s.cashClosings).values({
      cashAccountId: input.accountId,
      date: input.date,
      ...t,
      counted: input.counted,
      diff,
      note: input.note ?? null,
      closedBy: auth.userId,
    });
  } catch (e) {
    const err = e as { code?: string; cause?: { code?: string } };
    if (err.code === 'ER_DUP_ENTRY' || err.cause?.code === 'ER_DUP_ENTRY') {
      throw AppError.conflict('Bu kun allaqachon yopilgan');
    }
    throw e;
  }
  const c = (await listClosings(db, input.accountId)).find((x) => x.date === input.date);
  if (!c) throw AppError.notFound('Topilmadi');
  return c;
}
