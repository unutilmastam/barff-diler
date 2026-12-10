import { useSession } from '@barff/core';
import { formatMoney, type FinanceOverview } from '@barff/shared';
import { Card, EmptyState, Money, StatCard, cn } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import {
  AlarmClock,
  Banknote,
  HandCoins,
  Landmark,
  Scale,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { overviewQuery, type Period } from './api';
import { QueryState } from './common';
import { fmtDate } from './format';

/** Umumiy (docs/10 §A1): KPI, kunlik grafik, qarz yoshi, to'lov usullari, top qarzdorlar. */
export function OverviewTab({ period }: { period: Period }) {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery(overviewQuery(session, period));
  return (
    <QueryState
      pending={q.isPending}
      error={q.isError ? q.error : null}
      onRetry={() => void q.refetch()}
      retrying={q.isFetching}
    >
      {() => {
        if (!q.data) return null;
        const o = q.data;
        const k = o.kpi;
        return (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label={t('finance.kpi.revenue')}
                value={<Money value={k.revenue} short />}
                icon={<TrendingUp />}
              />
              <StatCard
                label={t('finance.kpi.paid')}
                value={<Money value={k.paid} short />}
                icon={<HandCoins />}
                tone="info"
              />
              <StatCard
                label={t('finance.kpi.debt')}
                value={<Money value={k.debtTotal} short />}
                icon={<Scale />}
                tone="warning"
                delta={
                  k.overdueDebt > 0
                    ? t('finance.kpi.overdue', { sum: formatMoney(k.overdueDebt) })
                    : undefined
                }
                deltaTone="negative"
              />
              <StatCard
                label={t('finance.kpi.net')}
                value={k.net === null ? '—' : <Money value={k.net} short />}
                icon={<Landmark />}
                tone={k.net !== null && k.net < 0 ? 'danger' : 'info'}
                delta={k.net === null ? t('finance.kpi.noCost') : undefined}
                deltaTone="neutral"
              />
              <StatCard
                label={t('finance.kpi.cash')}
                value={<Money value={k.cashOnHand} short />}
                icon={<Banknote />}
                tone="neutral"
              />
              <StatCard
                label={t('finance.kpi.courier')}
                value={<Money value={k.courierHolding} short />}
                icon={<Truck />}
                tone="neutral"
              />
            </div>
            <Card padding="lg" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-heading text-lg font-bold">{t('finance.chart.title')}</h2>
                <Legend />
              </div>
              <SeriesChart series={o.series} />
            </Card>
            <div className="grid gap-4 lg:grid-cols-3">
              <AgingCard aging={o.aging} />
              <MethodsCard methods={o.methods} />
              <TopDebtors items={o.topDebtors} />
            </div>
          </div>
        );
      }}
    </QueryState>
  );
}

function Legend() {
  const { t } = useTranslation();
  const item = (cls: string, label: string) => (
    <span className="inline-flex items-center gap-1.5 text-xs text-2">
      <span aria-hidden className={cn('size-2.5 rounded-sm', cls)} />
      {label}
    </span>
  );
  return (
    <div className="flex flex-wrap gap-3">
      {item('bg-primary', t('finance.chart.revenue'))}
      {item('bg-success', t('finance.chart.paid'))}
      {item('bg-warning', t('finance.chart.receivable'))}
    </div>
  );
}

/** Kunlik ustunlar (yetkazilgan va to'langan) + debitorlik chizig'i. Sof SVG — kutubxonasiz. */
function SeriesChart({ series }: { series: FinanceOverview['series'] }) {
  const { t } = useTranslation();
  if (series.every((d) => d.revenue === 0 && d.paid === 0 && d.receivable === 0)) {
    return (
      <EmptyState
        icon={<TrendingUp aria-hidden />}
        title={t('finance.chart.empty')}
        className="py-8"
      />
    );
  }
  const W = 720;
  const H = 220;
  const pad = 8;
  const n = series.length;
  const max = Math.max(1, ...series.map((d) => Math.max(d.revenue, d.paid, d.receivable)));
  const slot = (W - pad * 2) / n;
  const bw = Math.max(1, Math.min(14, slot / 2.6));
  const y = (v: number) => H - pad - (Math.max(v, 0) / max) * (H - pad * 2);
  const line = series
    .map(
      (d, i) =>
        `${i === 0 ? 'M' : 'L'}${(pad + slot * i + slot / 2).toFixed(1)},${y(d.receivable).toFixed(1)}`,
    )
    .join(' ');
  const first = series[0];
  const last = series[n - 1];
  return (
    <figure className="flex flex-col gap-1">
      <svg
        viewBox={`0 0 ${String(W)} ${String(H)}`}
        className="h-56 w-full"
        preserveAspectRatio="none"
        role="img"
        aria-label={t('finance.chart.title')}
      >
        {series.map((d, i) => {
          const x = pad + slot * i + slot / 2;
          return (
            <g key={d.date}>
              <title>
                {`${fmtDate(d.date)}: ${t('finance.chart.revenue')} ${formatMoney(d.revenue)}, ${t('finance.chart.paid')} ${formatMoney(d.paid)}`}
              </title>
              <rect
                x={x - bw - 1}
                y={y(d.revenue)}
                width={bw}
                height={H - pad - y(d.revenue)}
                rx={2}
                className="fill-current text-primary"
              />
              <rect
                x={x + 1}
                y={y(d.paid)}
                width={bw}
                height={H - pad - y(d.paid)}
                rx={2}
                className="fill-current text-success"
              />
            </g>
          );
        })}
        <path
          d={line}
          className="fill-none stroke-current text-warning"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {first && last ? (
        <figcaption className="flex justify-between text-xs text-3 tabular-nums">
          <span>{fmtDate(first.date)}</span>
          <span>{fmtDate(last.date)}</span>
        </figcaption>
      ) : null}
    </figure>
  );
}

const AGING_TONE = ['bg-success', 'bg-info', 'bg-warning', 'bg-danger'] as const;

function AgingCard({ aging }: { aging: FinanceOverview['aging'] }) {
  const { t } = useTranslation();
  const total = aging.reduce((a, x) => a + x.amount, 0);
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-heading text-base font-bold">
        <AlarmClock aria-hidden className="size-4.5 text-3" />
        {t('finance.aging.title')}
      </h2>
      {total === 0 ? (
        <p className="text-sm text-3">{t('finance.aging.none')}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {aging.map((a, i) => (
            <li key={a.bucket} className="flex flex-col gap-1">
              <div className="flex justify-between text-sm">
                <span className="text-2">
                  {t('finance.aging.days', { range: a.bucket })} ·{' '}
                  {t('finance.aging.shops', { count: a.shops })}
                </span>
                <Money value={a.amount} className="font-semibold" />
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                <div
                  className={cn('h-full rounded-full', AGING_TONE[i])}
                  style={{ width: `${String(Math.round((a.amount / total) * 100))}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function MethodsCard({ methods }: { methods: FinanceOverview['methods'] }) {
  const { t } = useTranslation();
  const total = methods.reduce((a, x) => a + x.amount, 0);
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-heading text-base font-bold">
        <HandCoins aria-hidden className="size-4.5 text-3" />
        {t('finance.methods.title')}
      </h2>
      <ul className="flex flex-col gap-2">
        {methods.map((m) => (
          <li key={m.method} className="flex items-center justify-between text-sm">
            <span className="text-2">{t(`finance.method.${m.method}`)}</span>
            <span className="flex items-baseline gap-2">
              <Money value={m.amount} className="font-semibold" />
              <span className="w-10 text-right text-xs text-3 tabular-nums">
                {total > 0 ? `${String(Math.round((m.amount / total) * 100))}%` : '—'}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function TopDebtors({ items }: { items: FinanceOverview['topDebtors'] }) {
  const { t } = useTranslation();
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-heading text-base font-bold">
        <Users aria-hidden className="size-4.5 text-3" />
        {t('finance.top.title')}
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-3">{t('finance.top.none')}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {items.map((d, i) => (
            <li key={d.shopId} className="flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0 truncate">
                <span className="mr-2 text-3 tabular-nums">{i + 1}.</span>
                {d.shopName}
              </span>
              <Money value={d.debt} className="shrink-0 font-semibold text-danger" />
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
