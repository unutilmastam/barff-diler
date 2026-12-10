import { useSession } from '@barff/core';
import {
  ACTIVITY_GROUPS,
  ACTIVITY_METRICS,
  formatMoney,
  type ActivityGroup,
  type ActivityRanking,
  type ActivityUser,
  type RankingPeriod,
} from '@barff/shared';
import {
  Card,
  EmptyState,
  Money,
  PageBody,
  PageHeader,
  SegmentedControl,
  Select,
  StatCard,
  Tabs,
  TabsList,
  TabsTrigger,
  cn,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  Activity,
  CircleCheck,
  HandCoins,
  PackageCheck,
  Radio,
  Route,
  ShoppingCart,
  Store,
  Trophy,
  TriangleAlert,
  UsersRound,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Period } from '../finance/api';
import { ExportButtons, PeriodBar, QueryState } from '../finance/common';
import { defaultPeriod } from '../finance/format';
import { activityExportPath, activitySummaryQuery, feedQuery, rankingQuery } from './api';
import { FEED_ACTIONS, fmtTime, useEventLabel, useMetricText } from './format';
import { Person } from './Person';

const TABS = ['staff', 'feed', 'ranking'] as const;
type Tab = (typeof TABS)[number];
const ICONS: Record<Tab, ReactNode> = {
  staff: <UsersRound aria-hidden />,
  feed: <Radio aria-hidden />,
  ranking: <Trophy aria-hidden />,
};

/** Faoliyat hisoboti (docs/15 §A): xodimlar, jonli lenta, reyting. */
export function ActivityPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('staff');
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  return (
    <>
      <PageHeader
        title={t('board.activity.title')}
        subtitle={t('board.activity.subtitle')}
        actions={
          <ExportButtons
            pdf={activityExportPath(period, 'pdf')}
            xlsx={activityExportPath(period, 'xlsx')}
            name={`faoliyat-${period.from}-${period.to}`}
          />
        }
      />
      <PageBody className="space-y-4">
        <Tabs
          value={tab}
          onValueChange={(v) => {
            const next = TABS.find((x) => x === v);
            if (next) setTab(next);
          }}
        >
          <TabsList aria-label={t('board.activity.title')}>
            {TABS.map((x) => (
              <TabsTrigger key={x} value={x}>
                {ICONS[x]}
                {t(`board.activity.tabs.${x}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div role="tabpanel" aria-label={t(`board.activity.tabs.${tab}`)}>
          {tab === 'staff' ? (
            <StaffTab period={period} onPeriod={setPeriod} />
          ) : tab === 'feed' ? (
            <FeedTab />
          ) : (
            <RankingTab />
          )}
        </div>
      </PageBody>
    </>
  );
}

function StaffTab({ period, onPeriod }: { period: Period; onPeriod: (p: Period) => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const [group, setGroup] = useState<ActivityGroup | ''>('');
  const q = useQuery(activitySummaryQuery(session, period, group || undefined));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PeriodBar value={period} onChange={onPeriod} />
        <Select
          label={t('board.activity.group')}
          value={group || 'all'}
          onValueChange={(v) => {
            setGroup(ACTIVITY_GROUPS.find((g) => g === v) ?? '');
          }}
          options={[
            { value: 'all', label: t('board.activity.allGroups') },
            ...ACTIVITY_GROUPS.map((g) => ({ value: g, label: t(`board.group.${g}`) })),
          ]}
          className="w-48"
        />
      </div>
      <QueryState
        pending={q.isPending}
        error={q.isError ? q.error : null}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      >
        {() => {
          if (!q.data) return null;
          const s = q.data.totals;
          return (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard
                  label={t('board.activity.totals.orders')}
                  value={s.orders}
                  icon={<ShoppingCart />}
                  delta={formatMoney(s.amount)}
                  deltaTone="neutral"
                />
                <StatCard
                  label={t('board.activity.totals.newShops')}
                  value={s.newShops}
                  icon={<Store />}
                  tone="info"
                />
                <StatCard
                  label={t('board.activity.totals.pickedPacks')}
                  value={s.pickedPacks}
                  icon={<PackageCheck />}
                  tone="neutral"
                />
                <StatCard
                  label={t('board.activity.totals.delivered')}
                  value={s.delivered}
                  icon={<CircleCheck />}
                  tone="info"
                  delta={
                    s.failed > 0
                      ? t('board.activity.totals.failed', { count: s.failed })
                      : undefined
                  }
                  deltaTone="negative"
                />
                <StatCard
                  label={t('board.activity.totals.cash')}
                  value={<Money value={s.cashCollected} short />}
                  icon={<HandCoins />}
                  tone="warning"
                />
                <StatCard
                  label={t('board.activity.totals.distance')}
                  value={t('board.km', { value: s.distanceKm.toFixed(1) })}
                  icon={<Route />}
                  tone="neutral"
                />
              </div>
              {q.data.users.length === 0 ? (
                <EmptyState
                  icon={<Activity aria-hidden />}
                  title={t('board.activity.empty')}
                  description={t('board.activity.emptyText')}
                />
              ) : (
                <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {q.data.users.map((u) => (
                    <li key={u.id}>
                      <UserCard user={u} date={period.to} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        }}
      </QueryState>
    </div>
  );
}

function UserCard({ user, date }: { user: ActivityUser; date: string }) {
  const { t } = useTranslation();
  const metric = useMetricText();
  const peak = Math.max(1, ...user.hours);
  return (
    <Link
      to="/activity/$id"
      params={{ id: user.id }}
      search={{ date }}
      className="block rounded-lg border border-border bg-surface p-4 shadow-xs transition-shadow hover:shadow-md focus-visible:shadow-ring focus-visible:outline-none"
    >
      <div className="flex items-center gap-3">
        <Person name={user.name} avatarUrl={user.avatarUrl} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{user.name}</p>
          <p className="text-xs text-3">
            {t(`roles.${user.role}`)}
            {user.firstAt && user.lastAt
              ? ` · ${fmtTime(user.firstAt)}–${fmtTime(user.lastAt)}`
              : ` · ${t('board.activity.noActions')}`}
          </p>
        </div>
        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold tabular-nums">
          {t('board.activity.actions', { count: user.actions })}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
        {ACTIVITY_METRICS[user.group].map((k) => (
          <div key={k} className="flex min-w-0 flex-col">
            <dt className="truncate text-xs text-3">{t(`board.metric.${k}`)}</dt>
            <dd
              className={cn(
                'truncate font-semibold tabular-nums',
                (k === 'farFromShop' || k === 'late' || k === 'shortages' || k === 'failed') &&
                  (user.metrics[k] ?? 0) > 0 &&
                  'text-danger',
              )}
            >
              {metric(k, user.metrics[k])}
            </dd>
          </div>
        ))}
      </dl>
      {/* Soatlar bo'yicha faollik (0–23) */}
      <div className="mt-3 flex h-8 items-end gap-px" aria-hidden>
        {user.hours.map((h, i) => (
          <span
            key={i}
            className={cn('flex-1 rounded-t-sm', h > 0 ? 'bg-primary' : 'bg-surface-2')}
            style={{ height: `${String(h > 0 ? 20 + (h / peak) * 80 : 12)}%` }}
          />
        ))}
      </div>
    </Link>
  );
}

function FeedTab() {
  const { t } = useTranslation();
  const session = useSession();
  const label = useEventLabel();
  const [action, setAction] = useState('');
  const q = useQuery(feedQuery(session));
  const items = (q.data?.items ?? []).filter((e) => !action || e.action === action);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="flex items-center gap-2 text-sm text-2">
          <span className="size-2 rounded-full bg-success motion-safe:animate-pulse-dot" />
          {t('board.feed.live')}
        </p>
        <Select
          label={t('board.feed.action')}
          value={action || 'all'}
          onValueChange={(v) => {
            setAction(v === 'all' ? '' : v);
          }}
          options={[
            { value: 'all', label: t('board.feed.allActions') },
            ...FEED_ACTIONS.map((a) => ({ value: a, label: label(a) })),
          ]}
          className="w-56"
        />
      </div>
      <QueryState
        pending={q.isPending}
        error={q.isError ? q.error : null}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      >
        {() =>
          items.length === 0 ? (
            <EmptyState icon={<Radio aria-hidden />} title={t('board.feed.empty')} />
          ) : (
            <Card padding="none">
              <ol className="divide-y divide-border">
                {items.map((e) => (
                  <li key={e.id} className="flex min-h-14 items-start gap-3 px-4 py-2.5">
                    <span className="w-12 shrink-0 pt-0.5 text-xs text-3 tabular-nums">
                      {fmtTime(e.at)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        {e.userId ? (
                          <Link
                            to="/activity/$id"
                            params={{ id: e.userId }}
                            className="font-semibold hover:underline"
                          >
                            {e.userName}
                          </Link>
                        ) : (
                          <span className="font-semibold">
                            {e.userName ?? t('board.feed.system')}
                          </span>
                        )}{' '}
                        <span className="text-2">{label(e.action).toLowerCase()}</span>
                      </p>
                      <p className="truncate text-xs text-3">
                        {e.orderId ? (
                          <Link
                            to="/orders/$id"
                            params={{ id: e.orderId }}
                            className="hover:underline"
                          >
                            {e.summary}
                          </Link>
                        ) : (
                          e.summary
                        )}
                      </p>
                    </div>
                    {e.amount !== null ? (
                      <Money value={e.amount} className="shrink-0 text-sm font-semibold" />
                    ) : null}
                  </li>
                ))}
              </ol>
            </Card>
          )
        }
      </QueryState>
    </div>
  );
}

function RankingTab() {
  const { t } = useTranslation();
  const session = useSession();
  const [period, setPeriod] = useState<RankingPeriod>('week');
  const q = useQuery(rankingQuery(session, period));
  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        aria-label={t('board.ranking.period')}
        size="sm"
        value={period}
        onValueChange={(v) => {
          setPeriod(v === 'month' ? 'month' : 'week');
        }}
        items={[
          { value: 'week', label: t('board.ranking.week') },
          { value: 'month', label: t('board.ranking.month') },
        ]}
        className="self-start"
      />
      <QueryState
        pending={q.isPending}
        error={q.isError ? q.error : null}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      >
        {() =>
          q.data ? (
            <div className="grid gap-4 lg:grid-cols-3">
              <RankCard
                title={t('board.ranking.agents')}
                rows={q.data.agents}
                value={(r) => formatMoney(r.value)}
                extra={(r) => t('board.ranking.orders', { count: r.extra ?? 0 })}
              />
              <RankCard
                title={t('board.ranking.couriers')}
                rows={q.data.couriers}
                value={(r) => t('board.ranking.delivered', { count: r.value })}
                extra={(r) =>
                  r.extra === null ? '' : t('board.ranking.onTime', { value: r.extra })
                }
              />
              <RankCard
                title={t('board.ranking.warehouse')}
                rows={q.data.warehouse}
                value={(r) => t('board.min', { count: Math.round(r.value) })}
                extra={(r) => t('board.ranking.picked', { count: r.extra ?? 0 })}
              />
            </div>
          ) : null
        }
      </QueryState>
    </div>
  );
}

type RankRow = ActivityRanking['agents'][number];

function RankCard({
  title,
  rows,
  value,
  extra,
}: {
  title: string;
  rows: readonly RankRow[];
  value: (r: RankRow) => string;
  extra: (r: RankRow) => string;
}) {
  const { t } = useTranslation();
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-heading text-base font-bold">
        <Trophy aria-hidden className="size-4.5 text-warning" />
        {title}
      </h2>
      {rows.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-3">
          <TriangleAlert aria-hidden className="size-4" />
          {t('board.ranking.empty')}
        </p>
      ) : (
        <ol className="flex flex-col gap-2">
          {rows.map((r, i) => (
            <li key={r.id}>
              <Link
                to="/activity/$id"
                params={{ id: r.id }}
                className="flex min-h-11 items-center gap-3 rounded-md px-1 hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
              >
                <span
                  className={cn(
                    'grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold',
                    i === 0 ? 'bg-warning text-on-primary' : 'bg-surface-2 text-2',
                  )}
                >
                  {i + 1}
                </span>
                <Person name={r.name} avatarUrl={r.avatarUrl} className="size-8 text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{r.name}</span>
                  <span className="block text-xs text-3">{extra(r)}</span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{value(r)}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
