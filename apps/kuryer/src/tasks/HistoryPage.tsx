import { errorMessage, useSession } from '@barff/core';
import { FAIL_REASONS } from '@barff/shared';
import {
  Button,
  EmptyState,
  ErrorState,
  Icon,
  Money,
  PageBody,
  PageHeader,
  SkeletonCard,
  StatusBadge,
} from '@barff/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { History } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { historyQuery } from './api';
import { dateTimeText } from './format';

/** Kuryer → Tarix: topshirilgan va yetkazilmagan buyurtmalar. */
export function HistoryPage() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useInfiniteQuery(historyQuery(session));
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <>
      <PageHeader title={t('courier.history.title')} />
      <PageBody>
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
          {q.isPending ? (
            <div className="flex flex-col gap-2" aria-busy="true">
              {Array.from({ length: 4 }, (_, i) => (
                <SkeletonCard key={i} className="h-20" />
              ))}
            </div>
          ) : q.isError ? (
            <ErrorState
              title={t('courier.history.loadError')}
              description={errorMessage(t, q.error)}
              onRetry={() => void q.refetch()}
              retrying={q.isFetching}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<History aria-hidden />}
              title={t('courier.history.empty')}
              description={t('courier.history.emptyText')}
            />
          ) : (
            <>
              <ul className="flex flex-col gap-2">
                {items.map((o) => {
                  const reason = FAIL_REASONS.find((r) => r === o.failReason);
                  return (
                    <li key={o.id}>
                      <Link
                        to="/task/$id"
                        params={{ id: o.id }}
                        className="flex flex-col gap-1 rounded-lg border border-border bg-bg-elevated p-3 focus-visible:shadow-ring focus-visible:outline-none"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="min-w-0 truncate font-semibold text-1">{o.shopName}</p>
                          <StatusBadge status={o.status} size="sm" />
                        </div>
                        <p className="truncate text-xs text-3">
                          {o.number} · {dateTimeText(o.at)}
                        </p>
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="truncate text-2">
                            {o.status === 'FAILED'
                              ? reason
                                ? t(`courier.failSheet.reasons.${reason}`)
                                : (o.failReason ?? '')
                              : t(`courier.pay.${o.paymentMethod}`)}
                          </span>
                          {o.status === 'DELIVERED' ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-1">
                              {o.cashCollected ? (
                                <Icon.CashCollect aria-hidden className="size-4 text-pay-cash" />
                              ) : null}
                              <Money value={o.cashCollected ?? o.total} />
                            </span>
                          ) : null}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {q.hasNextPage ? (
                <Button
                  variant="secondary"
                  loading={q.isFetchingNextPage}
                  onClick={() => void q.fetchNextPage()}
                >
                  {t('courier.history.more')}
                </Button>
              ) : null}
            </>
          )}
        </div>
      </PageBody>
    </>
  );
}
