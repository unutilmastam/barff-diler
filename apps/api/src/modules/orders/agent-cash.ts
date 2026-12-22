import type { AgentCash, CashPeriod } from '@barff/shared/agent-cash';
import { addDays, tashkentDate } from '@barff/shared';
import { and, count, eq, gte, inArray, isNull, or, sql, sum } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import type { AuthContext } from '../../plugins/auth';

/**
 * B102: agent "Naqd" kartasi — agent sotuvlaridan (o'z buyurtmalari) olingan pul, yoki agent
 * o'zi qabul qilgan qarz to'lovlari. Asl to'lov yozuvlari (storno qilinmagan) hisoblanadi —
 * bekor qilingan buyurtmaning puli storno bo'lgani uchun kirmaydi. Davr — to'lov vaqti
 * (Toshkent kuni): bugun, oxirgi 7 kun, oxirgi 30 kun yoki hammasi.
 */
const DAYS: Record<Exclude<CashPeriod, 'all'>, number> = { day: 0, week: 6, month: 29 };

function since(period: CashPeriod, now: Date): Date | null {
  if (period === 'all') return null;
  const d = addDays(tashkentDate(now), -DAYS[period]);
  return new Date(Date.UTC(d.y, d.m - 1, d.d) - 5 * 60 * 60 * 1000);
}

export async function agentCash(
  db: Db,
  auth: AuthContext,
  period: CashPeriod,
  now = new Date(),
): Promise<AgentCash> {
  const from = since(period, now);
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
      ),
    );
  return { period, cash: row?.cash ?? 0, transfer: row?.transfer ?? 0, count: row?.n ?? 0 };
}
