import { errorMessage, useSession } from '@barff/core';
import {
  WAREHOUSE_SENT_TABS,
  formatUzPhone,
  type WarehouseSentCard,
  type WarehouseSentTab,
} from '@barff/shared';
import {
  EmptyState,
  ErrorState,
  Icon,
  Money,
  PageBody,
  PageHeader,
  PlateBadge,
  SegmentedControl,
  Skeleton,
  StatusBadge,
  UserAvatar,
  cn,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Camera, ChevronRight, NotebookPen, Phone } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sentQuery, shortDateTime } from './api';

/**
 * B51: Ombor → Yuborilganlar: kuryerga berilgan buyurtmalar tarixi — kuryer kim, qayerda
 * (yo'lda), yetkazdimi; rasm/imzo/chek — tafsilotda.
 */
export function SentPage() {
  const { t } = useTranslation();
  const session = useSession();
  const [tab, setTab] = useState<WarehouseSentTab>('active');
  const q = useQuery(sentQuery(session, tab));

  let body;
  if (q.isPending) {
    body = (
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-36 w-full" />
        ))}
      </div>
    );
  } else if (q.isError) {
    body = (
      <ErrorState
        title={t('ombor.sent.loadError')}
        description={errorMessage(t, q.error)}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      />
    );
  } else if (q.data.items.length === 0) {
    body = (
      <EmptyState
        icon={<Icon.Courier aria-hidden />}
        title={t(`ombor.sent.empty.${tab}`)}
        description={t('ombor.sent.emptyText')}
      />
    );
  } else {
    body = (
      <ul
        className={cn(
          'stagger grid gap-3 md:grid-cols-2 xl:grid-cols-3',
          q.isPlaceholderData && 'opacity-60',
        )}
      >
        {q.data.items.map((o) => (
          <li key={o.id} className="min-w-0">
            <SentCard order={o} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      <PageHeader
        title={t('ombor.sent.title')}
        subtitle={q.data ? t('ombor.sent.count', { count: q.data.total }) : null}
      />
      <PageBody className="space-y-4">
        <SegmentedControl
          aria-label={t('ombor.sent.tabsLabel')}
          value={tab}
          onValueChange={(v) => {
            const next = WAREHOUSE_SENT_TABS.find((k) => k === v);
            if (next) setTab(next);
          }}
          items={WAREHOUSE_SENT_TABS.map((k) => ({ value: k, label: t(`ombor.sent.tab.${k}`) }))}
        />
        {body}
      </PageBody>
    </>
  );
}

function SentCard({ order }: { order: WarehouseSentCard }) {
  const { t } = useTranslation();
  const when =
    order.status === 'DELIVERED'
      ? t('ombor.sent.deliveredAt', { at: shortDateTime(order.deliveredAt) })
      : order.status === 'ON_THE_WAY'
        ? t('ombor.sent.departedAt', { at: shortDateTime(order.departedAt) })
        : t('ombor.sent.assignedAt', { at: shortDateTime(order.assignedAt) });
  return (
    <article
      data-sent-card={order.id}
      className="flex h-full min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-4 shadow-md"
    >
      <Link
        to="/sent/$id"
        params={{ id: order.id }}
        className="-m-1 block rounded-md p-1 focus-visible:shadow-ring focus-visible:outline-none"
      >
        <div className="flex items-start justify-between gap-2">
          <span className="font-heading text-[17px] font-extrabold tracking-tight text-1 tabular-nums">
            #{order.number.replace(/^[A-Z]+-/, '')}
          </span>
          <StatusBadge status={order.status} size="sm" />
        </div>
        <p className="mt-1.5 truncate text-[16px] leading-tight font-bold text-1">
          {order.shopName}
        </p>
        <p className="mt-0.5 truncate text-sm text-2">{order.addressText}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="text-2">{when}</span>
          <span className="font-semibold tabular-nums">
            {t('ombor.packs', { count: order.totalPacks })}
          </span>
          <Money value={order.total} className="font-semibold" />
          {order.source === 'LEDGER' ? (
            <span className="inline-flex items-center gap-1 font-semibold text-warning">
              <NotebookPen aria-hidden className="size-4" />
              {t('ledger.badge')}
            </span>
          ) : null}
          {order.hasProof ? (
            <span className="inline-flex items-center gap-1 text-success">
              <Camera aria-hidden className="size-4" />
              {t('ombor.sent.proof')}
            </span>
          ) : null}
        </div>
        <span className="sr-only">{t('ombor.sent.open')}</span>
      </Link>
      {order.courier ? (
        <div className="mt-auto flex items-center gap-3 border-t border-border pt-3">
          <UserAvatar name={order.courier.name} src={order.courier.avatarUrl} className="size-11" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-1">{order.courier.name}</p>
            {order.courier.vehicle ? (
              <PlateBadge value={order.courier.vehicle} className="mt-1 text-[11px]" />
            ) : null}
          </div>
          {order.courier.phone ? (
            <a
              href={`tel:${order.courier.phone}`}
              aria-label={t('ombor.sent.call', { phone: formatUzPhone(order.courier.phone) })}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-success-soft text-success focus-visible:shadow-ring focus-visible:outline-none"
            >
              <Phone aria-hidden className="size-5" />
            </a>
          ) : null}
          <Link
            to="/sent/$id"
            params={{ id: order.id }}
            aria-label={t('ombor.sent.open')}
            className="grid size-11 shrink-0 place-items-center rounded-full text-3 hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
          >
            <ChevronRight aria-hidden className="size-5" />
          </Link>
        </div>
      ) : null}
    </article>
  );
}
