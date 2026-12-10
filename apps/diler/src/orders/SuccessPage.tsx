import { useAuth, useCatalogFormat, useOutbox, useSession } from '@barff/core';
import { totalUnits } from '@barff/shared';
import { Card, ErrorState, Money, PageBody, Skeleton, SkeletonGroup, buttonClass } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { CheckCircle2, CloudUpload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { agentConfigQuery, orderQuery, routeParam } from './api';
import { ReceiptButton } from './receipt/ReceiptButton';

/** Muvaffaqiyat ekrani (docs/13 §5.6): raqam, magazin, summa; chek · yangi buyurtma · kuzatish. */
export function SuccessPage() {
  const params: unknown = useParams({ strict: false });
  const kind = routeParam(params, 'kind');
  const id = routeParam(params, 'id');
  return (
    <PageBody className="flex min-h-[70dvh] max-w-md flex-col items-center justify-center gap-5 py-8 text-center">
      {kind === 'queued' ? <Queued id={id} /> : <Sent id={id} />}
    </PageBody>
  );
}

function Check({ queued = false }: { queued?: boolean }) {
  return (
    <span
      aria-hidden
      className={
        queued
          ? 'grid size-24 place-items-center rounded-full bg-warning-soft text-warning motion-safe:animate-zoom-in'
          : 'grid size-24 place-items-center rounded-full bg-success-soft text-success motion-safe:animate-zoom-in'
      }
    >
      {queued ? <CloudUpload className="size-12" /> : <CheckCircle2 className="size-12" />}
    </span>
  );
}

function NextActions({ orderId }: { orderId: string | null }) {
  const { t } = useTranslation();
  return (
    <div className="flex w-full flex-col gap-2">
      <Link to="/catalog" className={buttonClass('primary', 'lg', true)}>
        {t('orders.success.newOrder')}
      </Link>
      {orderId ? (
        <Link
          to="/orders/$id"
          params={{ id: orderId }}
          className={buttonClass('secondary', 'lg', true)}
        >
          {t('orders.success.track')}
        </Link>
      ) : (
        <Link to="/outbox" className={buttonClass('secondary', 'lg', true)}>
          {t('nav.outbox')}
        </Link>
      )}
    </div>
  );
}

function Sent({ id }: { id: string }) {
  const { t } = useTranslation();
  const f = useCatalogFormat();
  const session = useSession();
  const order = useQuery(orderQuery(session, id));
  const config = useQuery(agentConfigQuery(session));
  if (order.isPending) {
    return (
      <SkeletonGroup className="flex w-full flex-col items-center gap-3">
        <Skeleton className="size-24 rounded-full" />
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-20 w-full" />
      </SkeletonGroup>
    );
  }
  if (order.isError) {
    return (
      <ErrorState
        title={t('orders.loadError')}
        description={t('common.networkError')}
        retryLabel={t('common.retry')}
        retrying={order.isFetching}
        onRetry={() => void order.refetch()}
      />
    );
  }
  const o = order.data;
  return (
    <>
      <Check />
      <div>
        <h1 className="font-heading text-xl font-bold">{t('orders.success.title')}</h1>
        <p className="mt-1 font-display text-lg font-bold tabular-nums" data-testid="order-number">
          {o.number}
        </p>
      </div>
      <Card className="flex w-full flex-col gap-1">
        <p className="font-semibold">{o.shopName}</p>
        <Money value={o.total} className="font-display text-2xl font-bold" />
        <p className="text-sm text-2">
          {t('cart.summary', {
            qty: f.qty(
              o.totalPacks,
              o.items.reduce((a, i) => a + i.qtyLoose, 0),
            ),
            units: o.items.reduce((a, i) => a + totalUnits(i.qtyPacks, i.qtyLoose, i.packSize), 0),
          })}
        </p>
      </Card>
      {config.data?.receiptEnabled ? <ReceiptButton order={o} className="w-full" /> : null}
      <NextActions orderId={o.id} />
    </>
  );
}

function Queued({ id }: { id: string }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const entry = useOutbox(user?.id ?? null)?.find((e) => e.id === id);
  return (
    <>
      <Check queued />
      <div>
        <h1 className="font-heading text-xl font-bold">{t('orders.success.queuedTitle')}</h1>
        <p className="mt-1 text-sm text-2">{t('orders.success.queuedText')}</p>
      </div>
      {entry ? (
        <Card className="flex w-full flex-col gap-1">
          <p className="font-semibold">{entry.label}</p>
          {entry.amount !== null ? (
            <Money value={entry.amount} className="font-display text-2xl font-bold" />
          ) : null}
        </Card>
      ) : null}
      <NextActions orderId={null} />
    </>
  );
}
