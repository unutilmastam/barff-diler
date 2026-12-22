import { useSession } from '@barff/core';
import {
  AGENT_ORDER_TABS,
  ORDER_STATUS_META,
  ORDER_STATUS_VALUES,
  type AgentOrderTab,
  type OrderStatus,
} from '@barff/shared';
import {
  EmptyState,
  ErrorState,
  Icon,
  PageBody,
  PageHeader,
  SegmentedControl,
  Select,
  Skeleton,
  SkeletonGroup,
  buttonClass,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FailedOrdersPanel } from '@barff/core/failed';
import { agentOrdersQuery } from './api';
import { OrderCard } from './OrderCard';

/** Buyurtmalarim (docs/13 §8): Bugun · Faol · Hammasi, holat filtri. */
export function OrdersPage() {
  const { t } = useTranslation();
  const session = useSession();
  const [tab, setTab] = useState<AgentOrderTab>('today');
  const [status, setStatus] = useState<OrderStatus | null>(null);
  const orders = useQuery(agentOrdersQuery(session, { tab, status, shopId: null }));

  let body;
  if (orders.isPending) {
    body = (
      <SkeletonGroup className="flex flex-col gap-2">
        <Skeleton className="h-18" />
        <Skeleton className="h-18" />
        <Skeleton className="h-18" />
      </SkeletonGroup>
    );
  } else if (orders.isError) {
    body = (
      <ErrorState
        title={t('orders.loadError')}
        description={t('common.networkError')}
        retryLabel={t('common.retry')}
        retrying={orders.isFetching}
        onRetry={() => void orders.refetch()}
      />
    );
  } else if (orders.data.items.length === 0) {
    body = (
      <EmptyState
        icon={<Icon.OrderTimeline aria-hidden />}
        title={t('orders.emptyTitle')}
        description={t('orders.emptyText')}
        action={
          <Link to="/catalog" className={buttonClass('primary')}>
            {t('orders.success.newOrder')}
          </Link>
        }
      />
    );
  } else {
    body = (
      <ul className="stagger flex flex-col gap-2" aria-label={t('nav.orders')}>
        {orders.data.items.map((o) => (
          <li key={o.id}>
            <OrderCard order={o} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      <PageHeader title={t('nav.orders')} />
      <PageBody className="flex max-w-3xl flex-col gap-3 pb-6">
        <FailedOrdersPanel />
        <SegmentedControl
          aria-label={t('orders.tabsLabel')}
          fullWidth
          value={tab}
          onValueChange={(v) => {
            const next = AGENT_ORDER_TABS.find((x) => x === v);
            if (next) setTab(next);
          }}
          items={AGENT_ORDER_TABS.map((x) => ({ value: x, label: t(`orders.tab.${x}`) }))}
        />
        <Select
          label={t('orders.statusFilter')}
          value={status ?? 'ALL'}
          options={[
            { value: 'ALL', label: t('orders.allStatuses') },
            ...ORDER_STATUS_VALUES.map((s) => ({ value: s, label: ORDER_STATUS_META[s].label })),
          ]}
          onValueChange={(v) => {
            setStatus(ORDER_STATUS_VALUES.find((s) => s === v) ?? null);
          }}
        />
        {body}
      </PageBody>
    </>
  );
}
