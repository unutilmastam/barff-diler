/**
 * Moliya umumiy yordamchilari (B17, docs/10 §A): sana oraliqlari, sozlamalar, kassa harakati,
 * magazin balansi va ochiq (to'lanmagan) buyurtmalar.
 */
import {
  DEFAULT_FINANCE_SETTINGS,
  ErrorCode,
  addDays,
  financeSettingsSchema,
  parseIsoDay,
  tashkentDate,
  toIsoDay,
  type CashMovementType,
  type FinanceSettings,
  type OpenOrder,
} from '@barff/shared';
import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';

export const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Toshkent kunining boshlanishi (UTC instant). */
export function dayStart(iso: string): Date {
  const d = parseIsoDay(iso);
  if (!d) throw AppError.badRequest('Sana noto‘g‘ri');
  return new Date(Date.UTC(d.y, d.m - 1, d.d) - TASHKENT_OFFSET_MS);
}

/** Toshkent kunining oxiri (keyingi kun boshlanishi, eksklyuziv). */
export function dayEnd(iso: string): Date {
  return new Date(dayStart(iso).getTime() + DAY_MS);
}

export function todayIso(now = new Date()): string {
  return toIsoDay(tashkentDate(now));
}

/** UTC instant → Toshkent sanasi (YYYY-MM-DD). */
export function isoDayOf(d: Date): string {
  return toIsoDay(tashkentDate(d));
}

/** Davr: berilmasa — joriy oy boshidan bugungacha. `to` ≥ `from`, 400 kundan oshmaydi. */
export function resolveRange(
  q: { from?: string | undefined; to?: string | undefined },
  now = new Date(),
): { from: string; to: string; start: Date; end: Date } {
  const today = tashkentDate(now);
  const to = q.to ?? toIsoDay(today);
  const from = q.from ?? toIsoDay({ y: today.y, m: today.m, d: 1 });
  if (from > to) throw AppError.badRequest('Davr noto‘g‘ri: boshlanish oxiridan keyin');
  const start = dayStart(from);
  const end = dayEnd(to);
  if (end.getTime() - start.getTime() > 400 * DAY_MS) {
    throw AppError.badRequest('Davr 400 kundan oshmasin');
  }
  return { from, to, start, end };
}

/** `from`..`to` oralig'idagi barcha sanalar. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const start = parseIsoDay(from);
  if (!start) return out;
  for (let d = start, i = 0; i < 400; i++, d = addDays(d, 1)) {
    const iso = toIsoDay(d);
    if (iso > to) break;
    out.push(iso);
  }
  return out;
}

/** SQL ifoda: UTC vaqt ustunidan Toshkent sanasi. */
export function tashkentDaySql(col: unknown) {
  return sql<string>`DATE_FORMAT(DATE_ADD(${col}, INTERVAL 5 HOUR), '%Y-%m-%d')`;
}

/* ------------------------------------------------------------------ sozlamalar */

export const FINANCE_SETTINGS_KEY = 'finance';

export async function financeSettings(db: DbExecutor): Promise<FinanceSettings> {
  const [row] = await db
    .select({ value: s.settings.value })
    .from(s.settings)
    .where(eq(s.settings.key, FINANCE_SETTINGS_KEY));
  const parsed = financeSettingsSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : DEFAULT_FINANCE_SETTINGS;
}

export async function saveFinanceSettings(
  db: DbExecutor,
  value: FinanceSettings,
): Promise<FinanceSettings> {
  await db
    .insert(s.settings)
    .values({ key: FINANCE_SETTINGS_KEY, value })
    .onDuplicateKeyUpdate({ set: { value } });
  return value;
}

/* ------------------------------------------------------------------ kassa */

/**
 * Kassa harakati + qoldiq keshi (o'sha tranzaksiyada). Chiqim qoldiqdan oshsa — 422:
 * kassa manfiy bo'la olmaydi.
 */
export async function moveCash(
  tx: DbExecutor,
  m: {
    accountId: number;
    type: CashMovementType;
    amount: number;
    userId: number | null;
    note?: string | null;
    ledgerEntryId?: number | null;
    expenseId?: number | null;
    tripId?: number | null;
    transferPeerId?: number | null;
  },
): Promise<number> {
  const [acc] = await tx
    .select()
    .from(s.cashAccounts)
    .where(eq(s.cashAccounts.id, m.accountId))
    .for('update');
  if (!acc) throw AppError.notFound('Kassa topilmadi');
  if (!acc.isActive && m.amount > 0) throw AppError.conflict('Kassa yopilgan (faol emas)');
  if (acc.balance + m.amount < 0) {
    throw new AppError(422, ErrorCode.CASH_INSUFFICIENT, 'Kassada yetarli mablag‘ yo‘q', {
      balance: acc.balance,
    });
  }
  const [res] = await tx.insert(s.cashMovements).values({
    cashAccountId: m.accountId,
    type: m.type,
    amount: m.amount,
    note: m.note ?? null,
    ledgerEntryId: m.ledgerEntryId ?? null,
    expenseId: m.expenseId ?? null,
    tripId: m.tripId ?? null,
    transferPeerId: m.transferPeerId ?? null,
    createdBy: m.userId,
  });
  await tx
    .update(s.cashAccounts)
    .set({ balance: sql`${s.cashAccounts.balance} + ${m.amount}` })
    .where(eq(s.cashAccounts.id, m.accountId));
  return res.insertId;
}

/** Kuryer naqdi tushadigan kassa: birinchi faol naqd kassa. */
export async function defaultCashAccountId(tx: DbExecutor): Promise<number> {
  const [acc] = await tx
    .select({ id: s.cashAccounts.id })
    .from(s.cashAccounts)
    .where(and(eq(s.cashAccounts.type, 'CASH'), eq(s.cashAccounts.isActive, true)))
    .orderBy(asc(s.cashAccounts.sortOrder), asc(s.cashAccounts.id))
    .limit(1);
  if (!acc) throw AppError.conflict('Faol naqd kassa yo‘q — Moliya → Kassa bo‘limida qo‘shing');
  return acc.id;
}

/* ------------------------------------------------------------------ magazin */

export interface OpenOrderRow extends OpenOrder {
  id: number;
  number: string;
  deliveredAt: Date | null;
  total: number;
  paid: number;
}

/** Yetkazilgan, to'liq to'lanmagan buyurtmalar — eskidan yangiga (FIFO tartibi). */
export async function openOrders(db: DbExecutor, shopId: number): Promise<OpenOrderRow[]> {
  const rows = await db
    .select({
      id: s.orders.id,
      publicId: s.orders.publicId,
      number: s.orders.number,
      deliveredAt: s.orders.deliveredAt,
      total: s.orders.total,
      paid: s.orders.paidAmount,
    })
    .from(s.orders)
    .where(
      and(
        eq(s.orders.shopId, shopId),
        eq(s.orders.status, 'DELIVERED'),
        isNull(s.orders.deletedAt),
        gt(s.orders.total, s.orders.paidAmount),
      ),
    )
    .orderBy(asc(s.orders.deliveredAt), asc(s.orders.id));
  return rows.map((r) => ({
    id: r.id,
    orderId: r.publicId,
    number: r.number,
    deliveredAt: r.deliveredAt,
    total: r.total,
    paid: r.paid,
    due: r.total - r.paid,
  }));
}

/**
 * "Qarzga" yopilganmi (docs/10 §A3): admin bloklagan yoki eng eski to'lanmagan buyurtma
 * `creditBlockDays` dan eski. Sabab matni yoki null.
 */
export async function creditBlockReason(
  db: DbExecutor,
  shop: { id: number; creditBlocked: boolean },
  now = new Date(),
): Promise<string | null> {
  if (shop.creditBlocked) return 'Bu magazinga "Qarzga" yopilgan (admin)';
  const cfg = await financeSettings(db);
  if (cfg.creditBlockDays === null) return null;
  const [oldest] = await db
    .select({ at: sql<Date | null>`MIN(${s.orders.deliveredAt})` })
    .from(s.orders)
    .where(
      and(
        eq(s.orders.shopId, shop.id),
        eq(s.orders.status, 'DELIVERED'),
        isNull(s.orders.deletedAt),
        gt(s.orders.total, s.orders.paidAmount),
      ),
    );
  const at = oldest?.at ? new Date(oldest.at) : null;
  if (!at) return null;
  const days = Math.floor((now.getTime() - at.getTime()) / DAY_MS);
  return days > cfg.creditBlockDays
    ? `Qarz ${String(days)} kundan beri to'lanmagan — "Qarzga" yopilgan`
    : null;
}

/** Buyurtmaga taqsimlangan summani qo'shadi (manfiy — storno) va to'lov holatini yangilaydi. */
export async function applyToOrder(tx: DbExecutor, orderId: number, delta: number): Promise<void> {
  await tx
    .update(s.orders)
    // MySQL SET chapdan o'ngga baholanadi: holat — eski `paid_amount` bilan, keyin summa.
    .set({
      paymentStatus: sql`CASE WHEN ${s.orders.paidAmount} + ${delta} >= ${s.orders.total} THEN 'PAID' WHEN ${s.orders.paidAmount} + ${delta} > 0 THEN 'PARTIAL' ELSE 'UNPAID' END`,
      paidAmount: sql`${s.orders.paidAmount} + ${delta}`,
    })
    .where(eq(s.orders.id, orderId));
}
