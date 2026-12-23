import { useSession } from '@barff/core';
import { formatMoney } from '@barff/shared';
import { CASH_PERIODS, agentCashSchema, type CashPeriod } from '@barff/shared/agent-cash';
import { Chip, Input, Sheet, cn } from '@barff/ui';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { CalendarDays, SlidersHorizontal } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { compactMoney } from './format';

const STORE_KEY = 'barff-cash-period';

/** B107: tez tanlov chiplari; "date" — alohida sana maydoni orqali. */
const CHIP_PERIODS = CASH_PERIODS.filter((p) => p !== 'date');

function readPeriod(): CashPeriod {
  try {
    const v = localStorage.getItem(STORE_KEY);
    return CHIP_PERIODS.find((p) => p === v) ?? 'day';
  } catch {
    return 'day';
  }
}

/** Bugungi Toshkent sanasi (YYYY-MM-DD) — sana tanlashning yuqori chegarasi. */
const todayIso = () => new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** 2026-12-22 → 22.12.2026 */
const dmy = (iso: string) => iso.split('-').reverse().join('.');

const agentCashQuery = (
  session: ReturnType<typeof useSession>,
  period: CashPeriod,
  date: string | null,
) =>
  queryOptions({
    queryKey: ['agent', 'cash', period, date],
    queryFn: ({ signal }) =>
      session.request(
        `/agent/cash?period=${period}${period === 'date' && date ? `&date=${date}` : ''}`,
        agentCashSchema,
        { signal },
      ),
  });

/**
 * B102: "Sotuv hajmi" o'rniga — agent sotuvlaridan olingan naqd pul (xuddi "Qarzlar" kabi
 * barcha magazinlar bo'yicha). Bosilsa — davr tanlash: bugun, kecha, 1 hafta, 1 oy, hammasi
 * yoki istalgan sana (B107).
 */
export function CashTile({ tileClass, disc }: { tileClass: string; disc: ReactNode }) {
  const { t, i18n } = useTranslation();
  const session = useSession();
  const [period, setPeriod] = useState<CashPeriod>(readPeriod);
  // B107: tanlangan sana (faqat shu safar — keyingi ochilishda oxirgi tez tanlov).
  const [date, setDate] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const q = useQuery(agentCashQuery(session, period, date));
  const choose = (p: CashPeriod) => {
    setPeriod(p);
    setDate(null);
    try {
      localStorage.setItem(STORE_KEY, p);
    } catch {
      // private rejim — tanlov faqat shu safar
    }
    setOpen(false);
  };
  const label = period === 'date' && date ? dmy(date) : t(`home.cashPeriods.${period}`);
  return (
    <li className="flex">
      <button
        type="button"
        data-testid="cash-tile"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
        className={cn(
          tileClass,
          'flex-1 text-left transition-transform focus-visible:shadow-ring focus-visible:outline-none active:scale-[0.98]',
        )}
      >
        {disc}
        <div className="relative min-w-0 flex-1">
          <p className="flex items-center gap-1 text-[13px] leading-tight font-medium text-2">
            {t('home.tileCash')}
            <SlidersHorizontal aria-hidden className="size-3.5 shrink-0 text-3" />
          </p>
          <p className="mt-1 font-heading text-[22px] leading-tight font-extrabold text-1 tabular-nums">
            {q.data ? compactMoney(q.data.cash, i18n.language) : q.isError ? '—' : '…'}
          </p>
          <span className="mt-1.5 inline-flex max-w-full rounded-full bg-success-soft px-2 py-0.5 text-[12px] font-semibold text-success">
            <span className="truncate">{label}</span>
          </span>
        </div>
      </button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={t('home.cashTitle')}
        description={t('home.cashText')}
      >
        <div className="flex flex-col gap-4 pb-2">
          <div className="flex flex-wrap gap-2">
            {CHIP_PERIODS.map((p) => (
              <Chip
                key={p}
                selected={period === p}
                onSelectedChange={() => {
                  choose(p);
                }}
              >
                {t(`home.cashPeriods.${p}`)}
              </Chip>
            ))}
          </div>
          <Input
            type="date"
            label={t('home.cashPickDate')}
            iconLeft={<CalendarDays aria-hidden />}
            max={todayIso()}
            value={period === 'date' && date ? date : ''}
            onChange={(e) => {
              const v = e.target.value;
              if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
              setDate(v);
              setPeriod('date');
            }}
          />
          {q.data ? (
            <dl className="grid grid-cols-2 gap-3 rounded-lg bg-surface-2 p-3 text-sm">
              <div>
                <dt className="text-3">{t('home.cashOnly')}</dt>
                <dd className="font-heading text-md font-bold tabular-nums">
                  {formatMoney(q.data.cash)}
                </dd>
              </div>
              <div>
                <dt className="text-3">{t('home.transferOnly')}</dt>
                <dd className="font-heading text-md font-bold tabular-nums">
                  {formatMoney(q.data.transfer)}
                </dd>
              </div>
            </dl>
          ) : null}
        </div>
      </Sheet>
    </li>
  );
}
