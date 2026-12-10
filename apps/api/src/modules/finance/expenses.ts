/**
 * Xarajatlar (B17, docs/10 §A5): kategoriya, kassa, chek rasmi. O'chirish yo'q — bekor qilish
 * kassaga teskari harakat bilan.
 */
import {
  parseIsoDay,
  toIsoDay,
  type Expense,
  type ExpenseCategory,
  type expenseCategoryInputSchema,
  type expenseCategoryPatchSchema,
  type expenseInputSchema,
  type expenseQuerySchema,
} from '@barff/shared';
import { and, asc, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { z } from 'zod';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { imageUrl } from '../../lib/files';
import type { AuthContext } from '../../plugins/auth';
import { moveCash, resolveRange } from './common';

function toCategory(r: typeof s.expenseCategories.$inferSelect): ExpenseCategory {
  return { id: r.id, name: r.name, icon: r.icon, isActive: r.isActive };
}

export async function listCategories(db: Db): Promise<ExpenseCategory[]> {
  const rows = await db
    .select()
    .from(s.expenseCategories)
    .orderBy(asc(s.expenseCategories.sortOrder), asc(s.expenseCategories.id));
  return rows.map(toCategory);
}

export async function createCategory(
  db: Db,
  input: z.output<typeof expenseCategoryInputSchema>,
): Promise<ExpenseCategory> {
  const [max] = await db
    .select({ n: sql<string>`COALESCE(MAX(${s.expenseCategories.sortOrder}), 0)` })
    .from(s.expenseCategories);
  const [res] = await db
    .insert(s.expenseCategories)
    .values({ name: input.name, icon: input.icon, sortOrder: Number(max?.n ?? 0) + 1 });
  return { id: res.insertId, name: input.name, icon: input.icon, isActive: true };
}

export async function patchCategory(
  db: Db,
  id: number,
  input: z.output<typeof expenseCategoryPatchSchema>,
): Promise<ExpenseCategory> {
  const [row] = await db.select().from(s.expenseCategories).where(eq(s.expenseCategories.id, id));
  if (!row) throw AppError.notFound('Kategoriya topilmadi');
  if (Object.keys(input).length > 0) {
    await db.update(s.expenseCategories).set(input).where(eq(s.expenseCategories.id, id));
  }
  return toCategory({ ...row, ...input });
}

const author = alias(s.users, 'exp_author');

function prevRange(from: string, to: string): { from: string; to: string } {
  const a = parseIsoDay(from);
  const b = parseIsoDay(to);
  if (!a || !b) return { from, to };
  const days = Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
  const pTo = new Date(Date.UTC(a.y, a.m - 1, a.d - 1));
  const pFrom = new Date(pTo.getTime() - days * 86_400_000);
  const iso = (d: Date) =>
    toIsoDay({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() });
  return { from: iso(pFrom), to: iso(pTo) };
}

export async function listExpenses(
  db: Db,
  q: z.output<typeof expenseQuerySchema>,
): Promise<{
  items: Expense[];
  total: number;
  byCategory: {
    categoryId: number;
    name: string;
    icon: ExpenseCategory['icon'];
    amount: number;
    prevAmount: number;
  }[];
}> {
  const r = resolveRange(q);
  const conds = [gte(s.expenses.spentAt, r.from), lte(s.expenses.spentAt, r.to)];
  if (q.categoryId) conds.push(eq(s.expenses.categoryId, q.categoryId));
  const rows = await db
    .select({
      e: s.expenses,
      categoryName: s.expenseCategories.name,
      icon: s.expenseCategories.icon,
      accountName: s.cashAccounts.name,
      by: author.fullName,
    })
    .from(s.expenses)
    .innerJoin(s.expenseCategories, eq(s.expenseCategories.id, s.expenses.categoryId))
    .innerJoin(s.cashAccounts, eq(s.cashAccounts.id, s.expenses.cashAccountId))
    .leftJoin(author, eq(author.id, s.expenses.createdBy))
    .where(and(...conds))
    .orderBy(desc(s.expenses.spentAt), desc(s.expenses.id))
    .limit(500);
  const items = rows.map((x): Expense => ({
    id: x.e.id,
    categoryId: x.e.categoryId,
    categoryName: x.categoryName,
    icon: x.icon,
    accountId: x.e.cashAccountId,
    accountName: x.accountName,
    amount: x.e.amount,
    spentAt: x.e.spentAt,
    note: x.e.note,
    receiptUrl: x.e.receiptKey ? imageUrl(x.e.receiptKey) : null,
    createdByName: x.by,
    createdAt: x.e.createdAt.toISOString(),
    cancelled: x.e.cancelledAt !== null,
  }));
  const prev = prevRange(r.from, r.to);
  const sumBy = async (from: string, to: string) =>
    db
      .select({
        categoryId: s.expenses.categoryId,
        n: sql<string>`SUM(${s.expenses.amount})`,
      })
      .from(s.expenses)
      .where(
        and(
          gte(s.expenses.spentAt, from),
          lte(s.expenses.spentAt, to),
          isNull(s.expenses.cancelledAt),
        ),
      )
      .groupBy(s.expenses.categoryId);
  const [cur, old, cats] = await Promise.all([
    sumBy(r.from, r.to),
    sumBy(prev.from, prev.to),
    listCategories(db),
  ]);
  const curMap = new Map(cur.map((x) => [x.categoryId, Number(x.n)]));
  const oldMap = new Map(old.map((x) => [x.categoryId, Number(x.n)]));
  const byCategory = cats
    .map((c) => ({
      categoryId: c.id,
      name: c.name,
      icon: c.icon,
      amount: curMap.get(c.id) ?? 0,
      prevAmount: oldMap.get(c.id) ?? 0,
    }))
    .filter((c) => c.amount > 0 || c.prevAmount > 0)
    .sort((a, b) => b.amount - a.amount);
  return {
    items,
    total: items.filter((i) => !i.cancelled).reduce((a, i) => a + i.amount, 0),
    byCategory,
  };
}

export async function createExpense(
  db: Db,
  auth: AuthContext,
  input: z.output<typeof expenseInputSchema>,
  receiptExists: (key: string) => boolean,
): Promise<void> {
  if (input.receiptKey && !receiptExists(input.receiptKey)) {
    throw AppError.badRequest('Chek rasmi topilmadi — qayta yuklang');
  }
  await db.transaction(async (tx) => {
    const [cat] = await tx
      .select()
      .from(s.expenseCategories)
      .where(eq(s.expenseCategories.id, input.categoryId));
    if (!cat?.isActive) throw AppError.badRequest('Kategoriya faol emas');
    const [res] = await tx.insert(s.expenses).values({
      categoryId: input.categoryId,
      cashAccountId: input.accountId,
      amount: input.amount,
      spentAt: input.spentAt,
      note: input.note ?? null,
      receiptKey: input.receiptKey ?? null,
      createdBy: auth.userId,
    });
    await moveCash(tx, {
      accountId: input.accountId,
      type: 'OUT_EXPENSE',
      amount: -input.amount,
      userId: auth.userId,
      expenseId: res.insertId,
      note: input.note ?? cat.name,
    });
  });
}

export async function cancelExpense(
  db: Db,
  auth: AuthContext,
  id: number,
  reason: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [e] = await tx.select().from(s.expenses).where(eq(s.expenses.id, id)).for('update');
    if (!e) throw AppError.notFound('Xarajat topilmadi');
    if (e.cancelledAt) throw AppError.conflict('Xarajat allaqachon bekor qilingan');
    await tx
      .update(s.expenses)
      .set({ cancelledAt: new Date(), cancelReason: reason })
      .where(eq(s.expenses.id, id));
    await moveCash(tx, {
      accountId: e.cashAccountId,
      type: 'REVERSAL',
      amount: e.amount,
      userId: auth.userId,
      expenseId: e.id,
      note: `Xarajat bekor: ${reason}`,
    });
  });
}
