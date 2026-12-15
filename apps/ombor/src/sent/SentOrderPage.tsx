import {
  DeliveryProofCard,
  LazyLiveTracking,
  OrderDocuments,
  errorMessage,
  isApiError,
  useSession,
} from '@barff/core';
import { ORDER_STATUS_META, formatUzPhone, type OrderDetail } from '@barff/shared';
import {
  Card,
  EmptyState,
  ErrorState,
  Icon,
  Money,
  PageBody,
  PageHeader,
  PlateBadge,
  Skeleton,
  StatusBadge,
  Timeline,
  UserAvatar,
  buttonClass,
  type TimelineItem,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { ArrowLeft, Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { sentOrderQuery, shortDateTime } from './api';

const MAPS_KEY: string | undefined = import.meta.env.VITE_YANDEX_MAPS_KEY?.trim()
  ? import.meta.env.VITE_YANDEX_MAPS_KEY
  : undefined;

/** B51: yuborilgan buyurtma — kuryer, jonli joylashuv (yo'lda), yetkazish rasmi/imzo, hujjatlar. */
export function SentOrderPage() {
  const { t } = useTranslation();
  const session = useSession();
  const params: unknown = useParams({ strict: false });
  const id =
    params && typeof params === 'object' && 'id' in params && typeof params.id === 'string'
      ? params.id
      : '';
  const q = useQuery(sentOrderQuery(session, id));

  const back = (
    <Link to="/sent" aria-label={t('ombor.back')} className={buttonClass('ghost', 'sm')}>
      <ArrowLeft aria-hidden className="size-5" />
    </Link>
  );

  let body;
  if (q.isPending) {
    body = (
      <div className="grid gap-3" aria-busy="true">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  } else if (q.isError) {
    body = isApiError(q.error, 'NOT_FOUND') ? (
      <EmptyState icon={<Icon.OrderTimeline aria-hidden />} title={t('ombor.sent.notFound')} />
    ) : (
      <ErrorState
        title={t('ombor.sent.loadError')}
        description={errorMessage(t, q.error)}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      />
    );
  } else {
    body = <SentDetails order={q.data} />;
  }

  return (
    <>
      <PageHeader title={q.data?.number ?? t('ombor.sent.title')} leading={back} />
      <PageBody className="mx-auto grid w-full max-w-3xl grid-cols-[minmax(0,1fr)] gap-4">
        {body}
      </PageBody>
    </>
  );
}

function SentDetails({ order }: { order: OrderDetail }) {
  const { t } = useTranslation();
  const timeline: TimelineItem[] = order.events
    .filter((e) => e.from !== e.to)
    .map((e, i, all) => ({
      key: `${String(i)}-${e.to}`,
      state: i === all.length - 1 && !ORDER_STATUS_META[order.status].final ? 'current' : 'done',
      title: ORDER_STATUS_META[e.to].label,
      description: [e.actorName, shortDateTime(e.at), e.note].filter(Boolean).join(' · '),
    }));
  const c = order.courier;
  return (
    <>
      <Card className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 truncate text-[17px] font-bold text-1">{order.shop.name}</p>
          <StatusBadge status={order.status} size="sm" />
        </div>
        <p className="text-sm text-2">{order.shop.addressText}</p>
        <p className="text-sm">
          {t('ombor.sent.total')}: <Money value={order.total} className="font-semibold" />
        </p>
      </Card>

      {c ? (
        <Card className="flex items-center gap-3" aria-label={t('ombor.sent.courier')}>
          <UserAvatar name={c.name} src={c.avatarUrl ?? null} className="size-14" />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-3">{t('ombor.sent.courier')}</p>
            <p className="truncate text-[16px] font-semibold text-1">{c.name}</p>
            {c.vehicle ? <PlateBadge value={c.vehicle} className="mt-1 text-xs" /> : null}
          </div>
          {c.phone ? (
            <a
              href={`tel:${c.phone}`}
              aria-label={t('ombor.sent.call', { phone: formatUzPhone(c.phone) })}
              className="grid size-12 shrink-0 place-items-center rounded-full bg-success-soft text-success focus-visible:shadow-ring focus-visible:outline-none"
            >
              <Phone aria-hidden className="size-5" />
            </a>
          ) : null}
        </Card>
      ) : null}

      {order.status === 'ON_THE_WAY' ? (
        <LazyLiveTracking orderId={order.id} mapsKey={MAPS_KEY} />
      ) : null}

      <DeliveryProofCard proof={order.deliveryProof} />

      <OrderDocuments orderId={order.id} number={order.number} />

      <Card>
        <h2 className="mb-3 font-heading text-md font-bold">{t('ombor.sent.history')}</h2>
        <Timeline items={timeline} />
      </Card>
    </>
  );
}
