import { z } from 'zod';

// B102: alohida kirish nuqtasi (`@barff/shared/agent-cash`) — boshqa ilovalar bundle'iga tushmaydi.

/** Agent "Naqd" kartasi davri: bugun, oxirgi 7 kun, oxirgi 30 kun, hammasi. */
export const CASH_PERIODS = ['day', 'week', 'month', 'all'] as const;
export type CashPeriod = (typeof CASH_PERIODS)[number];

export const agentCashQuerySchema = z.object({
  period: z.enum(CASH_PERIODS).default('day'),
});

/**
 * GET /agent/cash — agent sotuvlaridan olingan pul (barcha magazinlar bo'yicha, xuddi
 * "Qarzlar" kabi): naqd va o'tkazma alohida. Storno qilingan to'lovlar kirmaydi.
 */
export const agentCashSchema = z.object({
  period: z.enum(CASH_PERIODS),
  /** Naqd (so'm). */
  cash: z.number().int(),
  /** O'tkazma / onlayn (so'm). */
  transfer: z.number().int(),
  /** To'lovlar soni. */
  count: z.number().int().nonnegative(),
});
export type AgentCash = z.infer<typeof agentCashSchema>;
