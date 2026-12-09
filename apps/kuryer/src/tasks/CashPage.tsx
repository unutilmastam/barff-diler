import { errorMessage, useSession } from '@barff/core';
import {
  Card,
  EmptyState,
  ErrorState,
  Icon,
  Money,
  PageBody,
  PageHeader,
  Skeleton,
  cn,
} from '@barff/ui';
import { formatMoney } from '@barff/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cashQuery } from './api';
import { timeText } from './format';

/** Kuryer → Kassa (docs/06 §4): bugun olingan naqd, adminga topshirilmagani. */
export function CashPage() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery(cashQuery(session));

  return (
    <>
      <PageHeader title={t('courier.cash.title')} subtitle={t('courier.cash.today')} />
      <PageBody>
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
          {q.isPending ? (
            <div className="flex flex-col gap-3" aria-busy="true">
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : q.isError ? (
            <ErrorState
              title={t('courier.cash.loadError')}
              description={errorMessage(t, q.error)}
              onRetry={() => void q.refetch()}
              retrying={q.isFetching}
            />
          ) : q.data.orders.length === 0 ? (
            <EmptyState
              icon={<Icon.CashCollect aria-hidden />}
              title={t('courier.cash.empty')}
              description={t('courier.cash.emptyText')}
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Card className="flex flex-col gap-1">
                  <span className="text-xs font-semibold tracking-wide text-3 uppercase">
                    {t('courier.cash.total')}
                  </span>
                  <Money value={q.data.total} className="font-heading text-2xl font-bold" />
                </Card>
                <Card
                  className={cn(
                    'flex flex-col gap-1',
                    q.data.onHand > 0 && 'border-2 border-pay-cash bg-pay-cash-bg text-pay-cash',
                  )}
                >
                  <span className="text-xs font-semibold tracking-wide uppercase">
                    {t('courier.cash.onHand')}
                  </span>
                  <Money value={q.data.onHand} className="font-heading text-2xl font-bold" />
                </Card>
              </div>
              {q.data.onHand > 0 ? (
                <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-sm text-info">
                  <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
                  {t('courier.cash.hint')}
                </p>
              ) : null}
              <ul className="flex flex-col gap-2">
                {q.data.orders.map((o) => (
                  <li key={o.id}>
                    <Link
                      to="/task/$id"
                      params={{ id: o.id }}
                      className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-border bg-bg-elevated p-3 focus-visible:shadow-ring focus-visible:outline-none"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-1">{o.shopName}</p>
                        <p className="text-xs text-3">
                          {o.number} · {timeText(o.deliveredAt)}
                          {o.amount !== o.expected ? (
                            <span className="text-danger">
                              {' · '}
                              {t('courier.cash.diff', { sum: formatMoney(o.expected) })}
                            </span>
                          ) : null}
                        </p>
                      </div>
                      <div className="flex flex-col items-end">
                        <Money value={o.amount} className="font-heading font-bold tabular-nums" />
                        <span
                          className={cn(
                            'text-xs font-semibold',
                            o.handedOver ? 'text-success' : 'text-pay-cash',
                          )}
                        >
                          {o.handedOver ? t('courier.cash.handedOver') : t('courier.cash.pending')}
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </PageBody>
    </>
  );
}
