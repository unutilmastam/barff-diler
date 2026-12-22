import {
  DeliveryProofCard,
  LazyLiveTracking,
  OrderDocuments,
  errorMessage,
  isApiError,
  useCatalogFormat,
  useSession,
  BonusTag,
  itemKey,
} from '@barff/core';
import {
  FAIL_REASONS,
  ORDER_STATUS_META,
  formatMoney,
  restToPay,
  totalUnits,
  formatUzPhone,
  type OrderDetail,
  type OrderStatus,
} from '@barff/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Icon,
  Money,
  PageBody,
  PageHeader,
  Skeleton,
  SkeletonGroup,
  StatusBadge,
  Timeline,
  UserAvatar,
  buttonClass,
  toast,
  type TimelineItem,
} from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { AlertTriangle, NotebookPen, Pencil, Phone, XCircle } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCartStore } from '../cart/store';
import { agentConfigQuery, orderQuery, routeParam, transitionOrder } from './api';
import {
  FAILED_KEY,
  FailureCard,
  PrepaidWarning,
  resendOrder,
  useFailReasonLabel,
} from '@barff/core/failed';
import { MAPS_KEY } from '../shops/api';
import { BackButton } from './BackButton';
import { formatDateTime, formatShortDay } from './format';
import { ReceiptButton } from './receipt/ReceiptButton';

/** Odatiy yo'l — kelajak bosqichlar "kutilmoqda" sifatida ko'rsatiladi. */
const HAPPY_PATH: OrderStatus[] = [
  'NEW',
  'CONFIRMED',
  'PICKING',
  'READY',
  'ASSIGNED',
  'ACCEPTED',
  'ON_THE_WAY',
  'DELIVERED',
];

/** Buyurtma sahifasi (docs/13 §8): holat, timeline, PICK_ISSUE, tarkib, tahrir/bekor. */
export function OrderPage() {
  const { t } = useTranslation();
  const session = useSession();
  const id = routeParam(useParams({ strict: false }), 'id');
  const order = useQuery(orderQuery(session, id));

  let body;
  if (order.isPending) {
    body = (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-48" />
        <Skeleton className="h-32" />
      </SkeletonGroup>
    );
  } else if (order.isError) {
    body =
      isApiError(order.error) && order.error.status === 404 ? (
        <EmptyState
          icon={<Icon.OrderTimeline aria-hidden />}
          title={t('orders.notFound')}
          description={t('orders.notFoundText')}
        />
      ) : (
        <ErrorState
          title={t('orders.loadError')}
          description={t('common.networkError')}
          retryLabel={t('common.retry')}
          retrying={order.isFetching}
          onRetry={() => void order.refetch()}
        />
      );
  } else {
    body = <OrderDetails order={order.data} />;
  }

  return (
    <>
      <PageHeader
        leading={<BackButton fallback="/orders" />}
        title={order.data?.number ?? t('nav.orders')}
      />
      <PageBody className="flex max-w-2xl flex-col gap-3 pb-6">{body}</PageBody>
    </>
  );
}

function timelineItems(
  order: OrderDetail,
  editedLabel: string,
  failText: (e: OrderDetail['events'][number]) => string | null,
  rescheduledLabel: string,
): TimelineItem[] {
  const done: TimelineItem[] = order.events
    .filter((e, i) => !(e.from === e.to && i > 0 && e.to === 'NEW' && e.meta?.edited !== true))
    .map((e, i, all) => ({
      key: `${String(i)}-${e.to}`,
      state: i === all.length - 1 && !ORDER_STATUS_META[order.status].final ? 'current' : 'done',
      title:
        e.from === e.to
          ? e.to === 'FAILED'
            ? rescheduledLabel
            : editedLabel
          : ORDER_STATUS_META[e.to].label,
      description: [e.actorName, formatDateTime(e.at), failText(e), e.note]
        .filter(Boolean)
        .join(' · '),
    }));
  if (ORDER_STATUS_META[order.status].final) return done;
  const reached = new Set(order.events.map((e) => e.to));
  const idx = HAPPY_PATH.indexOf(order.status);
  const future = HAPPY_PATH.slice(idx >= 0 ? idx + 1 : 0)
    .filter((s) => !reached.has(s))
    .map<TimelineItem>((s) => ({
      key: `f-${s}`,
      state: 'pending',
      title: ORDER_STATUS_META[s].label,
    }));
  return [...done, ...future];
}

function OrderDetails({ order }: { order: OrderDetail }) {
  const { t } = useTranslation();
  const f = useCatalogFormat();
  const session = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const itemName = (n: { uz: string; ru: string }) => (i18n.language === 'ru' ? n.ru : n.uz);
  const startEdit = useCartStore((s) => s.startEdit);
  const config = useQuery(agentConfigQuery(session));
  const [busy, setBusy] = useState(false);
  const reasonLabel = useFailReasonLabel();
  // B100: tarixda "Yetkazilmadi" yonida aniq sabab; qayta yuborilgan sana.
  const failText = (e: OrderDetail['events'][number]) => {
    if (e.to === 'FAILED' && e.from !== e.to) {
      const r = e.meta?.failReason;
      return reasonLabel({
        reason: FAIL_REASONS.find((x) => x === r) ?? null,
      });
    }
    return typeof e.meta?.rescheduledTo === 'string'
      ? t('failed.planned', { date: formatShortDay(e.meta.rescheduledTo) })
      : null;
  };

  const resend = async (date: string) => {
    setBusy(true);
    try {
      const next = await resendOrder(session, order.id, date, order.version);
      qc.setQueryData(['orders', 'one', order.id], next);
      void qc.invalidateQueries({ queryKey: ['agent'] });
      void qc.invalidateQueries({ queryKey: FAILED_KEY });
      toast.success(t('failed.resent', { date: formatShortDay(date) }));
    } catch (e) {
      toast.error(errorMessage(t, e));
      void qc.invalidateQueries({ queryKey: ['orders', 'one', order.id] });
      throw e;
    } finally {
      setBusy(false);
    }
  };

  const move = async (to: OrderStatus, okText: string) => {
    setBusy(true);
    try {
      const next = await transitionOrder(session, order.id, { to, version: order.version });
      qc.setQueryData(['orders', 'one', order.id], next);
      void qc.invalidateQueries({ queryKey: ['agent'] });
      toast.success(okText);
    } catch (e) {
      toast.error(errorMessage(t, e));
      void qc.invalidateQueries({ queryKey: ['orders', 'one', order.id] });
    } finally {
      setBusy(false);
    }
  };

  const edit = () => {
    startEdit(
      { id: order.id, number: order.number, version: order.version, shopId: order.shopId },
      Object.fromEntries(
        order.items
          .filter((i) => i.isBonus !== true)
          .map((i) => [i.productId, totalUnits(i.qtyPacks, i.qtyLoose, i.packSize)]),
      ),
    );
    void navigate({ to: '/cart' });
  };

  const shortages = order.items.filter(
    (i) =>
      i.pickedQty !== null &&
      totalUnits(i.pickedQty, i.pickedLoose ?? 0, i.packSize) <
        totalUnits(i.qtyPacks, i.qtyLoose, i.packSize),
  );
  const canCancel = order.allowedTransitions.includes('CANCELLED');
  const canContinue = order.status === 'PICK_ISSUE' && order.allowedTransitions.includes('PICKING');
  const units = order.items.reduce((a, i) => a + totalUnits(i.qtyPacks, i.qtyLoose, i.packSize), 0);
  const loose = order.items.reduce((a, i) => a + i.qtyLoose, 0);

  const cancelButton = canCancel ? (
    <ConfirmDialog
      title={t('orders.cancelTitle')}
      description={t('orders.cancelText', { number: order.number })}
      confirmLabel={t('orders.cancel')}
      cancelLabel={t('common.back')}
      tone="danger"
      onConfirm={() => move('CANCELLED', t('orders.cancelled'))}
      // B101: oldindan olingan pul bor — ogohlantirish.
      {...((order.paidAmount ?? 0) > 0
        ? {
            children: (
              <PrepaidWarning
                text={t('failed.prepaidWarn', { amount: formatMoney(order.paidAmount ?? 0) })}
              />
            ),
          }
        : {})}
      trigger={
        <Button
          variant="ghost"
          disabled={busy}
          iconLeft={<XCircle aria-hidden className="size-4.5" />}
          className="text-danger"
        >
          {t('orders.cancel')}
        </Button>
      }
    />
  ) : null;

  return (
    <>
      {order.status === 'FAILED' && order.failure ? (
        <FailureCard
          failure={order.failure}
          canResend={order.failure.canReschedule}
          canCancel={false}
          busy={busy}
          onResend={resend}
        />
      ) : null}
      {/* Holat hero */}
      <Card className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={order.status} />
            {order.invoiceNo != null ? (
              <span
                data-testid="invoice-no"
                className="inline-flex items-center rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary tabular-nums"
              >
                {t('invoices.badge', { no: order.invoiceNo })}
              </span>
            ) : null}
            {order.source === 'LEDGER' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
                <NotebookPen aria-hidden className="size-3.5" />
                {t('ledger.badge')}
              </span>
            ) : null}
          </span>
          <span className="text-sm text-2 tabular-nums">{formatDateTime(order.createdAt)}</span>
        </div>
        <p className="font-semibold">{order.shopName}</p>
        <Money value={order.total} className="font-display text-2xl font-bold" />
        {order.discount > 0 ? (
          <p className="text-sm font-semibold text-success">
            {t('discount.line')}: −{formatMoney(order.discount)} ·{' '}
            <span className="font-normal text-3 line-through">{formatMoney(order.subtotal)}</span>
          </p>
        ) : null}
        <p className="text-sm text-2">
          {t('cart.summary', { qty: f.qty(order.totalPacks, loose), units })} ·{' '}
          {t(`orders.pay.${order.paymentMethod === 'ONLINE' ? 'TRANSFER' : order.paymentMethod}`)} ·{' '}
          {formatShortDay(order.deliveryDate)}
          {order.source === 'LEDGER' ? '' : `, ${order.deliverySlot.replace('-', '–')}`}
        </p>
        {(order.paidAmount ?? 0) > 0 ? (
          <p className="text-sm font-semibold text-success">
            {t('orders.paidLine', {
              paid: formatMoney(order.paidAmount ?? 0),
              rest: formatMoney(restToPay(order.total, order.paidAmount ?? 0)),
            })}
          </p>
        ) : null}
        {order.rejectReason ? (
          <p className="text-sm text-danger">
            {t('orders.reason')}: {order.rejectReason}
          </p>
        ) : null}
        {order.offlineCreatedAt ? (
          <p className="text-xs text-3">
            {t('orders.takenOffline', { time: formatDateTime(order.offlineCreatedAt) })}
          </p>
        ) : null}
      </Card>

      {/* Kamomad (docs/13 §8) */}
      {order.status === 'PICK_ISSUE' ? (
        <Card className="flex flex-col gap-3 border-danger bg-danger-soft" role="alert">
          <p className="flex items-center gap-2 font-semibold text-danger">
            <AlertTriangle aria-hidden className="size-5" />
            {t('orders.issue.title')}
          </p>
          <ul className="flex flex-col gap-1 text-sm">
            {shortages.map((i) => (
              <li key={i.productId}>
                {t('orders.issue.line', {
                  name: itemName(i.name),
                  want: f.qty(i.qtyPacks, i.qtyLoose),
                  got: f.qty(i.pickedQty ?? 0, i.pickedLoose ?? 0),
                })}
                {i.pickNote ? ` — ${i.pickNote}` : ''}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            {canContinue ? (
              <Button
                disabled={busy}
                onClick={() => void move('PICKING', t('orders.issue.continued'))}
              >
                {t('orders.issue.continue')}
              </Button>
            ) : null}
            {cancelButton}
            <a href={`tel:${order.shop.ownerPhone}`} className={buttonClass('secondary')}>
              <Phone aria-hidden className="size-4.5" />
              {t('orders.call')}
            </a>
          </div>
        </Card>
      ) : null}

      {order.priceChanges.length > 0 ? (
        <Card className="flex flex-col gap-1 border-warning" role="note">
          <p className="font-semibold text-warning">{t('orders.priceChanged')}</p>
          <ul className="text-sm text-2">
            {order.priceChanges.map((c) => {
              const item = order.items.find((i) => i.productId === c.productId);
              return (
                <li key={c.productId}>
                  {item ? itemName(item.name) : c.productId}: {formatMoney(c.expected)} →{' '}
                  {formatMoney(c.actual)}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {/* Harakatlar */}
      {order.canEdit ||
      (canCancel && order.status !== 'PICK_ISSUE') ||
      config.data?.receiptEnabled ? (
        <div className="flex flex-wrap gap-2">
          {order.canEdit ? (
            <Button
              variant="secondary"
              iconLeft={<Pencil aria-hidden className="size-4.5" />}
              onClick={edit}
            >
              {t('orders.edit')}
            </Button>
          ) : null}
          {config.data?.receiptEnabled &&
          order.status !== 'CANCELLED' &&
          order.status !== 'REJECTED' ? (
            <ReceiptButton order={order} />
          ) : null}
          {order.status !== 'PICK_ISSUE' ? cancelButton : null}
        </div>
      ) : null}

      {order.status === 'ON_THE_WAY' ? (
        <LazyLiveTracking orderId={order.id} mapsKey={MAPS_KEY} />
      ) : null}

      <DeliveryProofCard proof={order.deliveryProof} />

      {/* B45: nakladnoy va cheklar arxivi — PDF, printer, rasm. */}
      <OrderDocuments
        orderId={order.id}
        number={order.number}
        invoiceNo={order.invoiceNo ?? null}
        phone={order.shop.ownerPhone}
        receiptWidth={config.data?.receiptWidth ?? 58}
      />

      <Card className="flex flex-col gap-3">
        <h2 className="font-heading text-md font-bold">{t('orders.timeline')}</h2>
        <Timeline
          items={timelineItems(
            order,
            t('orders.editedEvent'),
            failText,
            t('failed.rescheduledEvent'),
          )}
        />
      </Card>

      <Card className="flex flex-col gap-2">
        <h2 className="font-heading text-md font-bold">{t('orders.items')}</h2>
        <ul className="flex flex-col divide-y divide-border">
          {order.items.map((i) => (
            <li key={itemKey(i)} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block truncate font-semibold">
                  {itemName(i.name)} · {f.volume(i.volumeMl, i.measureUnit)}
                </span>
                <span className="block text-sm text-2 tabular-nums">
                  {i.isBonus === true ? (
                    <>
                      {f.qty(i.qtyPacks, i.qtyLoose)} <BonusTag className="ml-1" />
                    </>
                  ) : (
                    <>
                      {f.qty(i.qtyPacks, i.qtyLoose)} × {formatMoney(i.unitPrice)}
                    </>
                  )}
                </span>
              </span>
              <Money value={i.lineTotal} className="shrink-0 font-semibold" />
            </li>
          ))}
        </ul>
        {order.comment ? (
          <p className="rounded-md bg-surface-2 px-3 py-2 text-sm">{order.comment}</p>
        ) : null}
      </Card>

      <Card className="flex flex-col gap-1">
        <h2 className="font-heading text-md font-bold">{t('orders.checkout.shop')}</h2>
        <p className="font-semibold">{order.shop.name}</p>
        <p className="text-sm text-2">{order.shop.ownerFullName}</p>
        <p className="text-sm text-2">{order.shop.addressText}</p>
        <a href={`tel:${order.shop.ownerPhone}`} className="text-sm text-primary tabular-nums">
          {formatUzPhone(order.shop.ownerPhone)}
        </a>
        {order.courier ? (
          <div className="mt-3 flex items-center gap-3 border-t border-border pt-3 text-sm">
            <UserAvatar
              name={order.courier.name}
              src={order.courier.avatarUrl ?? null}
              className="size-11"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-3">{t('orders.courier')}</span>
              <span className="block truncate font-semibold">{order.courier.name}</span>
              {order.courier.phone ? (
                <a href={`tel:${order.courier.phone}`} className="text-primary tabular-nums">
                  {formatUzPhone(order.courier.phone)}
                </a>
              ) : null}
            </span>
          </div>
        ) : null}
      </Card>
    </>
  );
}
