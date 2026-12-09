import { useSession } from '@barff/core';
import { STATS_PERIODS, formatMoneyShort, type StatsPeriod } from '@barff/shared';
import {
  Card,
  ErrorState,
  PageBody,
  PageHeader,
  SegmentedControl,
  Skeleton,
  SkeletonGroup,
  StatCard,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { agentStatsQuery } from './api';
import { BackButton } from './BackButton';
import { formatShortDay } from './format';

/** Mening statistikam (docs/13 §10): bugun/hafta/oy, kunlik ustunlar (kutubxonasiz). */
export function StatsPage() {
  const { t } = useTranslation();
  const session = useSession();
  const [period, setPeriod] = useState<StatsPeriod>('week');
  const stats = useQuery(agentStatsQuery(session, period));

  let body;
  if (stats.isPending) {
    body = (
      <SkeletonGroup className="grid grid-cols-2 gap-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="col-span-2 h-48" />
      </SkeletonGroup>
    );
  } else if (stats.isError) {
    body = (
      <ErrorState
        title={t('orders.stats.loadError')}
        description={t('common.networkError')}
        retryLabel={t('common.retry')}
        retrying={stats.isFetching}
        onRetry={() => void stats.refetch()}
      />
    );
  } else {
    const s = stats.data;
    const max = Math.max(1, ...s.days.map((d) => d.amount));
    body = (
      <>
        <div className="grid grid-cols-2 gap-3">
          <StatCard label={t('orders.stats.orders')} value={String(s.orders)} />
          <StatCard label={t('orders.stats.amount')} value={formatMoneyShort(s.amount)} />
          <StatCard label={t('orders.stats.newShops')} value={String(s.newShops)} />
          <StatCard label={t('orders.stats.delivered')} value={String(s.delivered)} />
        </div>
        {s.days.length > 1 ? (
          <Card className="flex flex-col gap-3">
            <h2 className="font-heading text-md font-bold">{t('orders.stats.byDay')}</h2>
            <ol className="flex h-40 items-end gap-1" aria-label={t('orders.stats.byDay')}>
              {s.days.map((d) => (
                <li
                  key={d.date}
                  className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
                >
                  <span
                    className="w-full rounded-t-sm bg-primary"
                    style={{
                      height: `${String(Math.max(2, Math.round((d.amount / max) * 100)))}%`,
                    }}
                    title={`${formatShortDay(d.date)}: ${formatMoneyShort(d.amount)}`}
                  />
                  <span className="sr-only">
                    {formatShortDay(d.date)}: {d.orders}, {formatMoneyShort(d.amount)}
                  </span>
                  {s.days.length <= 7 ? (
                    <span aria-hidden className="text-[11px] text-3 tabular-nums">
                      {formatShortDay(d.date)}
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          </Card>
        ) : null}
      </>
    );
  }

  return (
    <>
      <PageHeader leading={<BackButton fallback="/profile" />} title={t('nav.myStats')} />
      <PageBody className="flex max-w-2xl flex-col gap-3 pb-6">
        <SegmentedControl
          aria-label={t('orders.stats.period')}
          fullWidth
          value={period}
          onValueChange={(v) => {
            const p = STATS_PERIODS.find((x) => x === v);
            if (p) setPeriod(p);
          }}
          items={STATS_PERIODS.map((p) => ({ value: p, label: t(`orders.stats.${p}`) }))}
        />
        {body}
      </PageBody>
    </>
  );
}
