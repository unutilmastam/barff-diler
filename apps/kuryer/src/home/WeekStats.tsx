import { formatMoney, type CourierTasks } from '@barff/shared';
import { Card, cn } from '@barff/ui';
import { ChartColumn, TrendingDown, TrendingUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Hafta kuni qisqa nomi (Toshkent kuni — `YYYY-MM-DD`). */
function weekday(date: string, names: readonly string[]): string {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return names[d] ?? '';
}

/** "Kunlik statistika": 7 kunlik yetkazishlar ustunlari + bugungi naqd (kechagiga nisbatan). */
export function WeekStats({ week }: { week: CourierTasks['week'] }) {
  const { t } = useTranslation();
  if (week.length === 0) return null;
  const names = t('courier.home.weekdays').split(',');
  const max = Math.max(1, ...week.map((d) => d.delivered));
  const today = week.at(-1);
  const yesterday = week.at(-2);
  const delta =
    today && yesterday && yesterday.cash > 0
      ? Math.round(((today.cash - yesterday.cash) / yesterday.cash) * 100)
      : null;
  return (
    <Card padding="md" className="flex flex-col gap-3" data-testid="week-stats">
      <h2 className="flex items-center gap-2 font-heading text-base font-bold">
        <ChartColumn aria-hidden className="size-5 text-primary" />
        {t('courier.home.stats')}
      </h2>
      <div className="flex items-stretch gap-3">
        <ol
          className="flex min-w-0 flex-1 items-end justify-between gap-1.5 rounded-md bg-surface-2 px-2 pt-3 pb-2"
          aria-label={t('courier.home.stats')}
        >
          {week.map((d, i) => (
            <li key={d.date} className="flex flex-1 flex-col items-center gap-1">
              <span
                aria-hidden
                className={cn(
                  'w-full max-w-5 rounded-t-sm',
                  i === week.length - 1 ? 'bg-primary' : 'bg-primary/45',
                )}
                style={{ height: `${String(8 + (d.delivered / max) * 64)}px` }}
              />
              <span className="text-[11px] text-3">{weekday(d.date, names)}</span>
              <span className="sr-only">
                {t('courier.home.deliveredCount', { count: d.delivered })}
              </span>
            </li>
          ))}
        </ol>
        <div className="flex w-36 shrink-0 flex-col justify-center gap-1 rounded-md bg-primary-soft p-3">
          <span className="text-xs font-medium text-2">{t('courier.home.todayCash')}</span>
          <span className="figure text-lg leading-tight text-1">
            {formatMoney(today?.cash ?? 0)}
          </span>
          {delta !== null ? (
            <span
              className={cn(
                'inline-flex items-center gap-1 text-xs font-bold',
                delta < 0 ? 'text-danger' : 'text-success',
              )}
            >
              {delta < 0 ? (
                <TrendingDown aria-hidden className="size-3.5" />
              ) : (
                <TrendingUp aria-hidden className="size-3.5" />
              )}
              {`${delta > 0 ? '+' : ''}${String(delta)}%`}
            </span>
          ) : (
            <span className="text-xs text-3">
              {t('courier.home.deliveredCount', { count: today?.delivered ?? 0 })}
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}
