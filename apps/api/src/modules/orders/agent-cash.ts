import type { AgentCash, CashPeriod } from '@barff/shared/agent-cash';
import { addDays, tashkentDate } from '@barff/shared';
import { and, count, eq, gte, inArray, isNull, lt, or, sql, sum } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import type { AuthContext } from '../../plugins/auth';

/**
 * B102: agent "Naqd" kartasi — agent sotuvlaridan (o'z buyurtmalari) olingan pul, yoki agent
 * o'zi qabul qilgan qarz to'lovlari. Asl to'lov yozuvlari (storno qilinmagan) hisoblanadi —
 * bekor qilingan buyurtmaning puli storno bo'lgani uchun kirmaydi. Davr — to'lov vaqti
 * (Toshkent kuni): bugun, kecha, oxirgi 7 kun, oxirgi 30 kun, hammasi yoki tanlangan sana.
 */
const DAYS: Record<'day' | 'week' | 'month', number> = { day: 0, week: 6, month: 29 };

/** Toshkent kuni boshi (UTC vaqtda). */
const dayStart = (d: { y: number; m: number; d: number }) =>
  new Date(Date.UTC(d.y, d.m - 1, d.d) - 5 * 60 * 60 * 1000);

/** [from, to) oralig'i; null — chegarasiz. B107: kecha va tanlangan sana. */
function range(
  period: CashPeriod,
  now: Date,
  date?: string,
): { from: Date | null; to: Date | null } {
  const today = tashkentDate(now);
  if (period === 'all') return { from: null, to: null };
  if (period === 'yesterday') {
    return { from: dayStart(addDays(today, -1)), to: dayStart(today) };
  }
  if (period === 'date') {
    const [y = 0, m = 0, d = 0] = (date ?? '').split('-').map(Number);
    const day = date ? { y, m, d } : today;
    return { from: dayStart(day), to: dayStart(addDays(day, 1)) };
  }
  return { from: dayStart(addDays(today, -DAYS[period])), to: null };
}

export async function agentCash(
  db: Db,
  auth: AuthContext,
  period: CashPeriod,
  now = new Date(),
  date?: string,
): Promise<AgentCash> {
  const { from, to } = range(period, now, date);
  const isCash = sql`${s.ledgerEntries.type} = 'PAYMENT_CASH'`;
  const [row] = await db
    .select({
      cash: sum(sql`CASE WHEN ${isCash} THEN ${s.ledgerEntries.amount} ELSE 0 END`).mapWith(Number),
      transfer: sum(sql`CASE WHEN ${isCash} THEN 0 ELSE ${s.ledgerEntries.amount} END`).mapWith(
        Number,
      ),
      n: count(),
    })
    .from(s.ledgerEntries)
    .leftJoin(s.orders, eq(s.orders.id, s.ledgerEntries.orderId))
    .where(
      and(
        inArray(s.ledgerEntries.type, ['PAYMENT_CASH', 'PAYMENT_TRANSFER', 'PAYMENT_ONLINE']),
        isNull(s.ledgerEntries.reversedAt),
        isNull(s.ledgerEntries.reversalOfId),
        or(
          eq(s.orders.agentId, auth.userId),
          and(isNull(s.ledgerEntries.orderId), eq(s.ledgerEntries.createdBy, auth.userId)),
        ),
        from ? gte(s.ledgerEntries.createdAt, from) : undefined,
        to ? lt(s.ledgerEntries.createdAt, to) : undefined,
      ),
    );
  return {
    period,
    ...(period === 'date' && date ? { date } : {}),
    cash: row?.cash ?? 0,
    transfer: row?.transfer ?? 0,
    count: row?.n ?? 0,
  };
}
