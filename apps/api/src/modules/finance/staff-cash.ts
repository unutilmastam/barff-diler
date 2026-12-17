/**
 * B64: xodimlar qo'lidagi naqd va xodim qarzlari.
 * - Kuryer naqdi — reyslar orqali (cash.ts `handoverTrip`).
 * - Boshqa xodimlar (agent, omborchi ...) — kassasiz olingan naqd to'lovlar
 *   (`ledger_entries`: PAYMENT_CASH, kassa yo'q, `handover_id` bo'sh, storno qilinmagan).
 * - Kam topshirilgan summa → `staff_debts` (izoh bilan); qaytarilsa — kassaga.
 */
import {
  formatMoney,
  type StaffCashHolder,
  type StaffDebt,
  type StaffDebtPayInput,
  type handoverInputSchema,
} from '@barff/shared';
import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db, DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { ulid } from '../../lib/ulid';
import type { AuthContext } from '../../plugins/auth';
import { logActivity } from '../activity/log';
import { defaultCashAccountId, moveCash } from './common';

/** Kassaga tushmagan, xodim qo'lidagi naqd to'lovlar (kuryerdan tashqari). */
function heldWhere(userId?: number) {
  return and(
    eq(s.ledgerEntries.type, 'PAYMENT_CASH'),
    isNull(s.ledgerEntries.cashAccountId),
    isNull(s.ledgerEntries.handoverId),
    isNull(s.ledgerEntries.reversedAt),
    isNull(s.ledgerEntries.reversalOfId),
    ne(s.users.role, 'COURIER'),
    // B71: daftardan kiritilgan eski savdo puli — allaqachon topshirilgan, xodim qo'lida emas.
    sql`NOT EXISTS (SELECT 1 FROM ${s.orders} WHERE ${s.orders.id} = ${s.ledgerEntries.orderId} AND ${s.orders.source} = 'LEDGER')`,
    userId === undefined ? undefined : eq(s.ledgerEntries.createdBy, userId),
  );
}

export async function staffCashHolders(db: Db): Promise<StaffCashHolder[]> {
  const rows = await db
    .select({
      userId: s.users.publicId,
      name: s.users.fullName,
      role: s.users.role,
      expected: sql<string>`SUM(${s.ledgerEntries.amount})`,
      entries: sql<string>`COUNT(*)`,
      since: sql<Date>`MIN(${s.ledgerEntries.createdAt})`.mapWith(s.ledgerEntries.createdAt),
    })
    .from(s.ledgerEntries)
    .innerJoin(s.users, eq(s.users.id, s.ledgerEntries.createdBy))
    .where(heldWhere())
    .groupBy(s.users.id, s.users.publicId, s.users.fullName, s.users.role)
    .orderBy(asc(s.users.fullName));
  return rows
    .map((r) => ({
      userId: r.userId,
      name: r.name,
      role: r.role,
      expected: Number(r.expected),
      entries: Number(r.entries),
      since: r.since.toISOString(),
    }))
    .filter((r) => r.expected > 0);
}

/** Kam topshirilgan summa → xodim qarzi (shu tranzaksiyada). */
export async function recordShortage(
  tx: DbExecutor,
  auth: AuthContext,
  d: { userId: number; amount: number; note: string; tripId?: number; handoverId?: number },
): Promise<void> {
  if (d.amount <= 0) return;
  await tx.insert(s.staffDebts).values({
    publicId: ulid(),
    userId: d.userId,
    amount: d.amount,
    note: d.note.slice(0, 255),
    tripId: d.tripId ?? null,
    handoverId: d.handoverId ?? null,
    createdBy: auth.userId,
  });
}

async function staffUser(tx: DbExecutor, publicId: string) {
  const [u] = await tx
    .select({ id: s.users.id, name: s.users.fullName, role: s.users.role })
    .from(s.users)
    .where(eq(s.users.publicId, publicId))
    .limit(1);
  if (!u) throw AppError.notFound('Xodim topilmadi');
  return u;
}

/** Agent naqdini qabul qilish: kassaga kirim; kam bo'lsa — farq xodim qarziga. */
export async function handoverStaffCash(
  db: Db,
  auth: AuthContext,
  userPublicId: string,
  input: z.output<typeof handoverInputSchema> = {},
): Promise<{ expected: number; counted: number; debt: number }> {
  return db.transaction(async (tx) => {
    const user = await staffUser(tx, userPublicId);
    if (user.role === 'COURIER') {
      throw AppError.badRequest('Kuryer naqdi reys bo‘yicha qabul qilinadi');
    }
    const held = await tx
      .select({ id: s.ledgerEntries.id, amount: s.ledgerEntries.amount })
      .from(s.ledgerEntries)
      .innerJoin(s.users, eq(s.users.id, s.ledgerEntries.createdBy))
      .where(heldWhere(user.id))
      .for('update');
    const expected = held.reduce((a, r) => a + r.amount, 0);
    if (expected <= 0) throw AppError.conflict('Bu xodimda topshirilmagan naqd yo‘q');
    const counted = input.counted ?? expected;
    const trimmed = input.note?.trim() ?? '';
    const note = trimmed.length > 0 ? trimmed : null;
    if (counted !== expected && !note) {
      throw AppError.badRequest(
        `Kutilgan ${formatMoney(expected)}, qabul ${formatMoney(counted)} — farq sababini yozing`,
      );
    }
    const publicId = ulid();
    const [res] = await tx.insert(s.staffHandovers).values({
      publicId,
      userId: user.id,
      expected,
      counted,
      note,
      createdBy: auth.userId,
    });
    const handoverId = res.insertId;
    await tx
      .update(s.ledgerEntries)
      .set({ handoverId })
      .where(
        inArray(
          s.ledgerEntries.id,
          held.map((r) => r.id),
        ),
      );
    if (counted > 0) {
      await moveCash(tx, {
        accountId: input.accountId ?? (await defaultCashAccountId(tx)),
        type: 'IN_PAYMENT',
        amount: counted,
        userId: auth.userId,
        note: `${user.name}: qo‘ldagi naqd${note ? ` · ${note}` : ''}`,
      });
    }
    const debt = Math.max(expected - counted, 0);
    await recordShortage(tx, auth, {
      userId: user.id,
      amount: debt,
      handoverId,
      note: `Naqd topshirishda kam: kutilgan ${formatMoney(expected)}, berildi ${formatMoney(counted)}${note ? ` · ${note}` : ''}`,
    });
    await logActivity(tx, auth, {
      action: 'PAYMENT_RECEIVED',
      entity: 'user',
      entityId: userPublicId,
      summary:
        debt > 0
          ? `${user.name} naqdi qabul qilindi, ${formatMoney(debt)} xodim qarziga yozildi`
          : `${user.name} naqdi qabul qilindi`,
      amount: counted,
    });
    return { expected, counted, debt };
  });
}

export async function staffDebts(db: Db): Promise<StaffDebt[]> {
  const rows = await db
    .select({
      debt: s.staffDebts,
      userId: s.users.publicId,
      name: s.users.fullName,
      role: s.users.role,
    })
    .from(s.staffDebts)
    .innerJoin(s.users, eq(s.users.id, s.staffDebts.userId))
    .where(isNull(s.staffDebts.settledAt))
    .orderBy(asc(s.users.fullName), asc(s.staffDebts.id));
  const byUser = new Map<string, StaffDebt>();
  for (const r of rows) {
    const cur = byUser.get(r.userId) ?? {
      userId: r.userId,
      name: r.name,
      role: r.role,
      outstanding: 0,
      items: [],
    };
    cur.outstanding += r.debt.amount - r.debt.paid;
    cur.items.push({
      id: r.debt.publicId,
      amount: r.debt.amount,
      paid: r.debt.paid,
      note: r.debt.note,
      createdAt: r.debt.createdAt.toISOString(),
    });
    byUser.set(r.userId, cur);
  }
  return [...byUser.values()];
}

/** Xodim qarzini qaytarish: kassaga kirim, eski qarzlardan boshlab yopiladi (FIFO). */
export async function payStaffDebt(
  db: Db,
  auth: AuthContext,
  userPublicId: string,
  input: StaffDebtPayInput,
  now = new Date(),
): Promise<{ outstanding: number }> {
  return db.transaction(async (tx) => {
    const user = await staffUser(tx, userPublicId);
    const open = await tx
      .select()
      .from(s.staffDebts)
      .where(and(eq(s.staffDebts.userId, user.id), isNull(s.staffDebts.settledAt)))
      .orderBy(asc(s.staffDebts.id))
      .for('update');
    const total = open.reduce((a, d) => a + d.amount - d.paid, 0);
    if (total <= 0) throw AppError.conflict('Bu xodimning qarzi yo‘q');
    if (input.amount > total) {
      throw AppError.badRequest(`Summa qarzdan ko‘p (qarz: ${formatMoney(total)})`);
    }
    let left = input.amount;
    for (const d of open) {
      if (left <= 0) break;
      const take = Math.min(left, d.amount - d.paid);
      left -= take;
      const paid = d.paid + take;
      await tx
        .update(s.staffDebts)
        .set({ paid, settledAt: paid >= d.amount ? now : null })
        .where(eq(s.staffDebts.id, d.id));
    }
    const note = input.note?.trim();
    await moveCash(tx, {
      accountId: input.accountId ?? (await defaultCashAccountId(tx)),
      type: 'ADJUST',
      amount: input.amount,
      userId: auth.userId,
      note: `${user.name}: xodim qarzi qaytarildi${note ? ` · ${note}` : ''}`,
    });
    const outstanding = total - input.amount;
    await logActivity(tx, auth, {
      action: 'PAYMENT_RECEIVED',
      entity: 'user',
      entityId: userPublicId,
      summary: `${user.name} xodim qarzini qaytardi, qoldi ${formatMoney(outstanding)}`,
      amount: input.amount,
    });
    return { outstanding };
  });
}
