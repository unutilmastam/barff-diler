import { useSession } from '@barff/core';
import { Card, EmptyState, Money, PageBody, PageHeader, buttonClass, cn } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Contact, Phone, Truck } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '../finance/common';
import { fmtDateTime } from '../finance/format';
import { agentsQuery, couriersQuery } from './api';
import { Person } from './Person';

/** Agentlar (v2: dilerlar = savdo agentlari): bugun / oy savdosi, magazinlar, qarz. */
export function AgentsPage() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery(agentsQuery(session));
  return (
    <>
      <PageHeader
        title={t('board.agents.title')}
        subtitle={t('board.agents.subtitle')}
        actions={
          <Link to="/activity" className={buttonClass('secondary', 'sm')}>
            {t('nav.activity')}
          </Link>
        }
      />
      <PageBody>
        <QueryState
          pending={q.isPending}
          error={q.isError ? q.error : null}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        >
          {() =>
            !q.data ? null : q.data.items.length === 0 ? (
              <EmptyState
                icon={<Contact aria-hidden />}
                title={t('board.agents.empty')}
                description={t('board.agents.emptyText')}
              />
            ) : (
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {q.data.items.map((a) => (
                  <li key={a.id}>
                    <Card
                      padding="md"
                      className={cn('flex flex-col gap-3', !a.isActive && 'opacity-60')}
                    >
                      <Link
                        to="/activity/$id"
                        params={{ id: a.id }}
                        className="flex items-center gap-3 rounded-md hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
                      >
                        <Person name={a.name} avatarUrl={a.avatarUrl} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{a.name}</span>
                          <span className="block text-xs text-3">
                            {a.isActive
                              ? a.lastSeenAt
                                ? t('board.agents.lastSeen', { at: fmtDateTime(a.lastSeenAt) })
                                : t('board.agents.never')
                              : t('board.agents.inactive')}
                          </span>
                        </span>
                      </Link>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
                        <Metric
                          k={t('board.agents.today')}
                          v={
                            <>
                              {a.todayOrders} · <Money value={a.todayAmount} short />
                            </>
                          }
                        />
                        <Metric
                          k={t('board.agents.month')}
                          v={
                            <>
                              {a.monthOrders} · <Money value={a.monthAmount} short />
                            </>
                          }
                        />
                        <Metric k={t('board.agents.shops')} v={a.shops} />
                        <Metric
                          k={t('board.agents.debt')}
                          v={<Money value={a.debt} short />}
                          danger={a.debt > 0}
                        />
                      </dl>
                      {a.phone ? (
                        <a
                          href={`tel:${a.phone}`}
                          className={cn(buttonClass('ghost', 'sm'), 'self-start')}
                        >
                          <Phone aria-hidden className="size-4" />
                          {a.phone}
                        </a>
                      ) : null}
                    </Card>
                  </li>
                ))}
              </ul>
            )
          }
        </QueryState>
      </PageBody>
    </>
  );
}

function Metric({ k, v, danger = false }: { k: string; v: ReactNode; danger?: boolean }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-3">{k}</dt>
      <dd className={cn('font-semibold tabular-nums', danger && 'text-danger')}>{v}</dd>
    </div>
  );
}

const COURIER_TONE = {
  FREE: 'bg-success',
  BUSY: 'bg-info',
  OFF: 'bg-surface-3',
} as const;

/** Kuryerlar: holat, hozirgi yuklama, bugun yetkazilgan. */
export function CouriersPage() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery(couriersQuery(session));
  return (
    <>
      <PageHeader
        title={t('board.couriers.title')}
        subtitle={t('board.couriers.subtitle')}
        actions={
          <Link to="/tracking" className={buttonClass('secondary', 'sm')}>
            {t('nav.tracking')}
          </Link>
        }
      />
      <PageBody>
        <QueryState
          pending={q.isPending}
          error={q.isError ? q.error : null}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        >
          {() =>
            !q.data ? null : q.data.items.length === 0 ? (
              <EmptyState
                icon={<Truck aria-hidden />}
                title={t('board.couriers.empty')}
                description={t('board.couriers.emptyText')}
              />
            ) : (
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {q.data.items.map((c) => (
                  <li key={c.id}>
                    <Card padding="md" className="flex flex-col gap-3">
                      <Link
                        to="/activity/$id"
                        params={{ id: c.id }}
                        className="flex items-center gap-3 rounded-md hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
                      >
                        <Person name={c.name} avatarUrl={null} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{c.name}</span>
                          <span className="block truncate text-xs text-3">{c.vehicle ?? '—'}</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                          <span
                            aria-hidden
                            className={cn('size-2.5 rounded-full', COURIER_TONE[c.status ?? 'OFF'])}
                          />
                          {t(`board.couriers.status.${c.status ?? 'OFF'}`)}
                        </span>
                      </Link>
                      <dl className="grid grid-cols-3 gap-2 text-sm">
                        <Metric k={t('board.couriers.active')} v={c.activeOrders} />
                        <Metric k={t('board.couriers.packs')} v={c.activePacks} />
                        <Metric k={t('board.couriers.delivered')} v={c.deliveredToday} />
                      </dl>
                      {c.phone ? (
                        <a
                          href={`tel:${c.phone}`}
                          className={cn(buttonClass('ghost', 'sm'), 'self-start')}
                        >
                          <Phone aria-hidden className="size-4" />
                          {c.phone}
                        </a>
                      ) : null}
                    </Card>
                  </li>
                ))}
              </ul>
            )
          }
        </QueryState>
      </PageBody>
    </>
  );
}
