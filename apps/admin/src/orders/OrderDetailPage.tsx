import {
  DeliveryProofCard,
  OrderDocuments,
  errorMessage,
  isApiError,
  openPdf,
  useAuth,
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
  type AdminOrderDetail,
  type FailReason,
  type OrderEvent,
  type OrderStatus,
  type StockShortage,
} from '@barff/shared';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  MapView,
  PageBody,
  PageHeader,
  Skeleton,
  StatusBadge,
  Textarea,
  Timeline,
  buttonClass,
  cn,
  toast,
  type MapViewLabels,
  type TimelineItem,
} from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import {
  ArrowLeft,
  Ban,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  MapPinOff,
  NotebookPen,
  Pencil,
  Phone,
  Play,
  ShieldAlert,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ORDERS_KEY,
  adminOrderQuery,
  forceStatus,
  neighbours,
  patchOrder,
  saveNote,
  shortageOf,
  transition,
} from './api';
import { FAILED_KEY, FailureCard, resendOrder, useFailReasonLabel } from '@barff/core/failed';
import { ForceDialog, ReasonDialog, ShortageDialog } from './dialogs';
import { EditSheet, type EditValues } from './EditSheet';
import { formatDateTime, formatDay, formatMeters } from './format';

const MAPS_KEY: string | undefined = import.meta.env.VITE_YANDEX_MAPS_KEY?.trim()
  ? import.meta.env.VITE_YANDEX_MAPS_KEY
  : undefined;

function useParamId(): string {
  const params: unknown = useParams({ strict: false });
  if (params && typeof params === 'object' && 'id' in params) {
    const v = params.id;
    if (typeof v === 'string') return v;
  }
  return '';
}

/** Admin → Buyurtma (docs/06 /admin/orders/:id). */
export function OrderDetailPage() {
  const { t } = useTranslation();
  const session = useSession();
  const id = useParamId();
  const q = useQuery(adminOrderQuery(session, id));

  const header = (
    <PageHeader
      title={q.data?.order.number ?? t('adminOrders.title')}
      leading={
        <Link
          to="/orders"
          aria-label={t('adminOrders.detail.back')}
          className={cn(buttonClass('ghost'), 'size-11 shrink-0 px-0')}
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
      }
      actions={
        q.data ? (
          <span className="flex items-center gap-2">
            {q.data.order.invoiceNo != null ? (
              <span className="inline-flex items-center rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary tabular-nums">
                {t('invoices.badge', { no: q.data.order.invoiceNo })}
              </span>
            ) : null}
            {q.data.order.source === 'LEDGER' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
                <NotebookPen aria-hidden className="size-3.5" />
                {t('ledger.badge')}
              </span>
            ) : null}
            <StatusBadge status={q.data.order.status} />
          </span>
        ) : null
      }
    />
  );

  if (q.isPending) {
    return (
      <>
        {header}
        <PageBody className="grid gap-4 lg:grid-cols-[1fr_360px]" aria-busy="true">
          <div className="flex flex-col gap-4">
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
          <Skeleton className="h-80 w-full" />
        </PageBody>
      </>
    );
  }
  if (q.isError) {
    const notFound = isApiError(q.error, 'NOT_FOUND');
    return (
      <>
        {header}
        <PageBody>
          {notFound ? (
            <EmptyState
              icon={<Icon.OrderNew aria-hidden />}
              title={t('adminOrders.detail.notFound')}
              action={
                <Link to="/orders" className={buttonClass('secondary')}>
                  {t('adminOrders.detail.back')}
                </Link>
              }
            />
          ) : (
            <ErrorState
              title={t('adminOrders.detail.loadError')}
              description={errorMessage(t, q.error)}
              retryLabel={t('common.retry')}
              onRetry={() => void q.refetch()}
              retrying={q.isFetching}
            />
          )}
        </PageBody>
      </>
    );
  }
  return (
    <>
      {header}
      <Detail detail={q.data} />
    </>
  );
}

function Detail({ detail }: { detail: AdminOrderDetail }) {
  const { t, i18n } = useTranslation();
  const fmt = useCatalogFormat();
  const session = useSession();
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const o = detail.order;
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<'reject' | 'cancel' | 'force' | 'edit' | null>(null);
  const [shortage, setShortage] = useState<{ lines: StockShortage[]; to: OrderStatus } | null>(
    null,
  );
  const [draft, setDraft] = useState<string | null>(null);
  const note = draft ?? detail.adminNote ?? '';
  const noteDirty = draft !== null;

  const can = (to: OrderStatus) => o.allowedTransitions.includes(to);
  const isManager = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const itemName = (n: { uz: string; ru: string }) => (i18n.language === 'ru' ? n.ru : n.uz);
  const stockBy = new Map(detail.stock.map((s) => [s.productId, s]));
  const nav = neighbours(o.id);

  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ORDERS_KEY }),
      qc.invalidateQueries({ queryKey: FAILED_KEY }),
    ]);
  };
  const failed = o.status === 'FAILED';
  // B101: oldindan olingan pul bor — bekor/rad qilishdan oldin ogohlantirish.
  const prepaidWarn =
    (o.paidAmount ?? 0) > 0
      ? t('failed.prepaidWarn', { amount: formatMoney(o.paidAmount ?? 0) })
      : undefined;

  const fail = (e: unknown) => {
    if (isApiError(e, 'VERSION_CONFLICT') || isApiError(e, 'INVALID_TRANSITION')) {
      toast.error(t('adminOrders.detail.conflict'));
      void refresh();
      return;
    }
    toast.error(errorMessage(t, e));
  };

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      setDialog(null);
      setShortage(null);
      await refresh();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const move = async (to: OrderStatus, opts: { note?: string; allowShortage?: boolean } = {}) => {
    setBusy(true);
    try {
      await transition(session, o.id, { to, ...opts }, o.version);
      toast.success(
        to === 'CONFIRMED'
          ? t('adminOrders.detail.confirmed')
          : to === 'REJECTED'
            ? t('adminOrders.detail.rejected')
            : to === 'CANCELLED'
              ? t('adminOrders.detail.cancelled')
              : ORDER_STATUS_META[to].label,
      );
      setDialog(null);
      setShortage(null);
      await refresh();
    } catch (e) {
      const lines = shortageOf(e);
      if (lines && isManager) setShortage({ lines, to });
      else fail(e);
    } finally {
      setBusy(false);
    }
  };

  const confirmTarget: OrderStatus | null = can('CONFIRMED')
    ? 'CONFIRMED'
    : o.status === 'PICK_ISSUE' && can('PICKING')
      ? 'PICKING'
      : null;

  // Klaviatura: A — tasdiqlash, R — rad, E — tahrir, J/K — keyingi/oldingi (docs/06).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || dialog !== null || shortage !== null || busy)
        return;
      const el = e.target;
      if (
        el instanceof HTMLElement &&
        (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
      ) {
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'a' && confirmTarget === 'CONFIRMED') void move('CONFIRMED');
      else if (k === 'r' && can('REJECTED')) setDialog('reject');
      else if (k === 'e' && detail.editable) setDialog('edit');
      else if (k === 'j' && nav.next)
        void navigate({ to: '/orders/$id', params: { id: nav.next } });
      else if (k === 'k' && nav.prev)
        void navigate({ to: '/orders/$id', params: { id: nav.prev } });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });

  const creditOver =
    o.paymentMethod === 'CREDIT' &&
    detail.shop.creditLimit > 0 &&
    o.total > detail.shop.creditAvailable;
  const point =
    o.shop.lat !== null && o.shop.lng !== null ? { lat: o.shop.lat, lng: o.shop.lng } : null;
  const mapLabels: Partial<MapViewLabels> = {
    unavailableTitle: t('shops.map.unavailableTitle'),
    noKeyText: t('shops.map.noKeyText'),
    failedText: t('shops.map.failedText'),
    retry: t('common.retry'),
  };

  const rejectChips = [
    t('adminOrders.detail.rejectChips.debt'),
    t('adminOrders.detail.rejectChips.closed'),
    t('adminOrders.detail.rejectChips.duplicate'),
    t('adminOrders.detail.rejectChips.stock'),
  ];

  return (
    <PageBody className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex min-w-0 flex-col gap-4">
        {/* B100: yetkazilmadi — aniq sabab, qayta yuborish / bekor qilish */}
        {failed && o.failure ? (
          <FailureCard
            failure={o.failure}
            canResend={o.failure.canReschedule}
            canCancel={can('CANCELLED')}
            busy={busy}
            onCancel={() => {
              setDialog('cancel');
            }}
            onResend={async (date) => {
              setBusy(true);
              try {
                await resendOrder(session, o.id, date, o.version);
                toast.success(t('failed.resent', { date: formatDay(date) }));
                await refresh();
              } catch (e) {
                fail(e);
                throw e;
              } finally {
                setBusy(false);
              }
            }}
          />
        ) : null}
        {/* Magazin */}
        <Card className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-3">{t('adminOrders.detail.shop')}</p>
              <h2 className="truncate font-heading text-lg font-bold">{o.shop.name}</h2>
              <p className="text-sm text-2">
                {o.shop.ownerFullName} ·{' '}
                {t('adminOrders.detail.orders', { count: detail.shop.ordersCount })}
              </p>
            </div>
            <a
              href={`tel:${o.shop.ownerPhone}`}
              aria-label={`${t('adminOrders.detail.call')}: ${formatUzPhone(o.shop.ownerPhone)}`}
              className={cn(buttonClass('secondary'), 'shrink-0')}
            >
              <Phone aria-hidden className="size-4" />
              <span className="hidden sm:inline">{formatUzPhone(o.shop.ownerPhone)}</span>
            </a>
          </div>
          {detail.shop.status !== 'ACTIVE' ? (
            <p className="flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
              <Ban aria-hidden className="size-4" />
              {t('adminOrders.detail.blocked')}
            </p>
          ) : null}
          <dl className="grid grid-cols-3 gap-2 text-sm">
            <div className="rounded-md bg-surface-2 p-2">
              <dt className="text-xs text-3">{t('adminOrders.detail.debt')}</dt>
              <dd
                className={cn('font-semibold tabular-nums', detail.shop.debt > 0 && 'text-danger')}
              >
                {formatMoney(detail.shop.debt)}
              </dd>
            </div>
            <div className="rounded-md bg-surface-2 p-2">
              <dt className="text-xs text-3">{t('adminOrders.detail.limit')}</dt>
              <dd className="font-semibold tabular-nums">{formatMoney(detail.shop.creditLimit)}</dd>
            </div>
            <div className="rounded-md bg-surface-2 p-2">
              <dt className="text-xs text-3">{t('adminOrders.detail.creditLeft')}</dt>
              <dd className="font-semibold tabular-nums">
                {formatMoney(detail.shop.creditAvailable)}
              </dd>
            </div>
          </dl>
          {creditOver ? (
            <p
              role="alert"
              className="flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm font-semibold text-danger"
            >
              <TriangleAlert aria-hidden className="size-4" />
              {t('adminOrders.detail.creditOver')}
            </p>
          ) : null}
          <div className="text-sm">
            <p>
              <span className="text-3">{t('adminOrders.detail.address')}: </span>
              {o.shop.addressText}
            </p>
            {detail.shop.landmark ? (
              <p>
                <span className="text-3">{t('adminOrders.detail.landmark')}: </span>
                {detail.shop.landmark}
              </p>
            ) : null}
          </div>
          {point ? (
            <MapView
              apiKey={MAPS_KEY}
              center={point}
              zoom={16}
              interactive={false}
              markers={[{ id: o.shop.id, ...point, label: o.shop.name }]}
              labels={mapLabels}
              className="h-44 overflow-hidden rounded-md"
            />
          ) : null}
        </Card>

        {/* Diler */}
        <Card className="flex flex-col gap-2">
          <p className="text-[13px] font-medium text-3">{t('adminOrders.detail.agent')}</p>
          {detail.agent ? (
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold">{detail.agent.name}</span>
              {detail.agent.phone ? (
                <a
                  href={`tel:${detail.agent.phone}`}
                  className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary"
                >
                  <Phone aria-hidden className="size-4" />
                  {formatUzPhone(detail.agent.phone)}
                </a>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-2">{t('adminOrders.detail.noAgent')}</p>
          )}
          {detail.farFromShop && detail.distanceM !== null ? (
            <p className="flex items-center gap-2 rounded-md bg-warning-soft px-3 py-2 text-sm font-semibold text-1">
              <MapPinOff aria-hidden className="size-4 text-warning" />
              {t('adminOrders.farMeters', { meters: formatMeters(detail.distanceM) })}
            </p>
          ) : null}
          {o.offlineCreatedAt ? (
            <p className="text-sm text-2">
              {t('adminOrders.detail.offline')}: {formatDateTime(o.offlineCreatedAt)}
            </p>
          ) : null}
        </Card>

        {/* Tarkib */}
        <Card className="flex flex-col gap-2 overflow-hidden">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-md font-bold">{t('adminOrders.detail.items')}</h2>
            <span className="text-sm text-2">
              {formatDay(o.deliveryDate)} · {o.deliverySlot.replace('-', '–')} ·{' '}
              {t(`adminOrders.pay.${o.paymentMethod}`)}
            </span>
          </div>
          {(o.paidAmount ?? 0) > 0 ? (
            <p className="text-sm font-semibold text-success">
              {t('orders.paidLine', {
                paid: formatMoney(o.paidAmount ?? 0),
                rest: formatMoney(restToPay(o.total, o.paidAmount ?? 0)),
              })}
            </p>
          ) : null}
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-3">
                  <th className="py-2 font-semibold">{t('adminOrders.detail.product')}</th>
                  <th className="py-2 pl-3 text-right font-semibold whitespace-nowrap">
                    {t('adminOrders.detail.qty')}
                  </th>
                  <th className="py-2 pl-3 text-right font-semibold whitespace-nowrap">
                    {t('adminOrders.detail.price')}
                  </th>
                  <th className="py-2 pl-3 text-right font-semibold whitespace-nowrap">
                    {t('adminOrders.detail.sum')}
                  </th>
                  <th className="py-2 pl-3 font-semibold">{t('adminOrders.detail.stock')}</th>
                </tr>
              </thead>
              <tbody>
                {o.items.map((it) => {
                  const st = stockBy.get(it.productId);
                  const ok = st
                    ? st.available >= totalUnits(it.qtyPacks, it.qtyLoose, it.packSize)
                    : false;
                  return (
                    <tr key={itemKey(it)} className="border-b border-border last:border-0">
                      <td className="py-2 font-semibold">
                        {itemName(it.name)}
                        {it.isBonus === true ? <BonusTag className="ml-2" /> : null}
                      </td>
                      <td className="py-2 pl-3 text-right whitespace-nowrap tabular-nums">
                        {fmt.qty(it.qtyPacks, it.qtyLoose)}
                      </td>
                      <td className="py-2 pl-3 text-right whitespace-nowrap tabular-nums">
                        {formatMoney(it.unitPrice)}
                      </td>
                      <td className="py-2 pl-3 text-right font-semibold whitespace-nowrap tabular-nums">
                        {formatMoney(it.lineTotal)}
                      </td>
                      <td className="py-2 pl-3">
                        <span
                          data-stock={ok ? 'ok' : 'low'}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
                            ok ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning',
                          )}
                        >
                          {ok ? (
                            <Check aria-hidden className="size-3.5" />
                          ) : (
                            <TriangleAlert aria-hidden className="size-3.5" />
                          )}
                          {ok
                            ? t('adminOrders.detail.stockOk', {
                                qty: fmt.units(st?.available ?? 0, it.packSize),
                              })
                            : t('adminOrders.detail.stockLow', {
                                qty: fmt.units(Math.max(st?.available ?? 0, 0), it.packSize),
                              })}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {o.discount > 0 ? (
            <div className="flex items-baseline justify-between border-t border-border pt-2 text-sm">
              <span className="text-2">{t('discount.line')}</span>
              <span className="font-semibold tabular-nums text-success">
                −{formatMoney(o.discount)}
              </span>
            </div>
          ) : null}
          <div className="flex items-baseline justify-between border-t border-border pt-2">
            <span className="text-sm text-2">{t('adminOrders.detail.total')}</span>
            <span className="font-heading text-xl font-bold tabular-nums">
              {formatMoney(o.total)}
            </span>
          </div>
          {o.comment ? (
            <p className="rounded-md bg-surface-2 px-3 py-2 text-sm">
              <span className="text-3">{t('adminOrders.detail.comment')}: </span>
              {o.comment}
            </p>
          ) : null}
        </Card>
      </div>

      {/* O'ng panel: harakatlar, izoh, tarix */}
      <div className="flex flex-col gap-4 lg:sticky lg:top-4">
        <Card className="flex flex-col gap-2">
          <h2 className="font-heading text-md font-bold">{t('adminOrders.detail.actions')}</h2>
          {confirmTarget ? (
            <Button
              tone={confirmTarget === 'CONFIRMED' ? 'confirmed' : 'picking'}
              size="lg"
              fullWidth
              loading={busy && dialog === null}
              iconLeft={
                confirmTarget === 'CONFIRMED' ? <Check aria-hidden /> : <Play aria-hidden />
              }
              onClick={() => void move(confirmTarget)}
              aria-keyshortcuts={confirmTarget === 'CONFIRMED' ? 'A' : undefined}
            >
              {confirmTarget === 'CONFIRMED'
                ? t('adminOrders.detail.confirm')
                : t('adminOrders.detail.continue')}
            </Button>
          ) : null}
          {detail.editable ? (
            <Button
              variant="secondary"
              fullWidth
              iconLeft={<Pencil aria-hidden />}
              aria-keyshortcuts="E"
              onClick={() => {
                setDialog('edit');
              }}
            >
              {t('adminOrders.detail.edit')}
            </Button>
          ) : null}
          {can('REJECTED') ? (
            <Button
              variant="danger"
              fullWidth
              iconLeft={<X aria-hidden />}
              aria-keyshortcuts="R"
              onClick={() => {
                setDialog('reject');
              }}
            >
              {t('adminOrders.detail.reject')}
            </Button>
          ) : null}
          {can('CANCELLED') && !failed ? (
            <Button
              variant="ghost"
              fullWidth
              iconLeft={<Ban aria-hidden />}
              onClick={() => {
                setDialog('cancel');
              }}
            >
              {t('adminOrders.detail.cancel')}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            fullWidth
            iconLeft={<FileText aria-hidden />}
            onClick={() => {
              openPdf(session, `/orders/${encodeURIComponent(o.id)}/invoice.pdf`).catch(
                (e: unknown) => {
                  toast.error(errorMessage(t, e));
                },
              );
            }}
          >
            {t('adminOrders.detail.invoice')}
          </Button>
          {detail.canForce ? (
            <Button
              variant="ghost"
              fullWidth
              iconLeft={<ShieldAlert aria-hidden />}
              onClick={() => {
                setDialog('force');
              }}
            >
              {t('adminOrders.detail.force')}
            </Button>
          ) : null}
          <div className="flex items-center justify-between gap-2 pt-1">
            <p className="hidden text-xs text-3 lg:block">{t('adminOrders.detail.shortcuts')}</p>
            <div className="ml-auto flex gap-1">
              <IconButton
                variant="ghost"
                label={t('adminOrders.detail.prev')}
                icon={<ChevronUp aria-hidden />}
                disabled={!nav.prev}
                aria-keyshortcuts="K"
                onClick={() => {
                  if (nav.prev) void navigate({ to: '/orders/$id', params: { id: nav.prev } });
                }}
              />
              <IconButton
                variant="ghost"
                label={t('adminOrders.detail.next')}
                icon={<ChevronDown aria-hidden />}
                disabled={!nav.next}
                aria-keyshortcuts="J"
                onClick={() => {
                  if (nav.next) void navigate({ to: '/orders/$id', params: { id: nav.next } });
                }}
              />
            </div>
          </div>
        </Card>

        {isManager ? (
          <Card className="flex flex-col gap-2">
            <Textarea
              label={t('adminOrders.detail.note')}
              placeholder={t('adminOrders.detail.notePlaceholder')}
              value={note}
              maxLength={500}
              rows={2}
              onChange={(e) => {
                setDraft(e.target.value);
              }}
            />
            {noteDirty ? (
              <Button
                variant="secondary"
                size="sm"
                className="self-end"
                loading={busy}
                onClick={() =>
                  void run(async () => {
                    await saveNote(session, o.id, note);
                    setDraft(null);
                  }, t('adminOrders.detail.noteSaved'))
                }
              >
                {t('adminOrders.detail.noteSave')}
              </Button>
            ) : null}
          </Card>
        ) : null}

        <DeliveryProofCard proof={o.deliveryProof} />

        {/* B45: nakladnoy va cheklar arxivi — PDF, printer, rasm. */}
        <OrderDocuments
          orderId={o.id}
          number={o.number}
          invoiceNo={o.invoiceNo ?? null}
          phone={o.shop.ownerPhone}
        />

        <Card className="flex flex-col gap-3">
          <h2 className="font-heading text-md font-bold">{t('adminOrders.detail.timeline')}</h2>
          <Timeline items={useTimeline(o.events, o.status)} />
        </Card>
      </div>

      <ReasonDialog
        open={dialog === 'reject'}
        onOpenChange={(v) => {
          setDialog(v ? 'reject' : null);
        }}
        title={t('adminOrders.detail.rejectTitle', { number: o.number })}
        confirmLabel={t('adminOrders.detail.reject')}
        warning={prepaidWarn}
        chips={rejectChips}
        busy={busy}
        onConfirm={(reason) => void move('REJECTED', { note: reason })}
      />
      <ReasonDialog
        open={dialog === 'cancel'}
        onOpenChange={(v) => {
          setDialog(v ? 'cancel' : null);
        }}
        title={t('adminOrders.detail.cancelTitle', { number: o.number })}
        description={failed ? t('failed.cancelText') : undefined}
        warning={prepaidWarn}
        confirmLabel={t('adminOrders.detail.cancel')}
        chips={
          failed
            ? [
                t('failed.cancelChips.closed'),
                t('failed.cancelChips.refused'),
                t('failed.cancelChips.duplicate'),
              ]
            : []
        }
        busy={busy}
        onConfirm={(reason) => void move('CANCELLED', { note: reason })}
      />
      <ShortageDialog
        lines={shortage?.lines ?? null}
        busy={busy}
        onClose={() => {
          setShortage(null);
        }}
        onConfirm={() => {
          if (shortage) void move(shortage.to, { allowShortage: true });
        }}
      />
      {detail.canForce ? (
        <ForceDialog
          open={dialog === 'force'}
          onOpenChange={(v) => {
            setDialog(v ? 'force' : null);
          }}
          current={o.status}
          busy={busy}
          onConfirm={(to, reason) =>
            void run(
              () => forceStatus(session, o.id, { to, reason, version: o.version }),
              t('adminOrders.detail.forceDone'),
            )
          }
        />
      ) : null}
      {dialog === 'edit' ? (
        <EditSheet
          detail={detail}
          open
          onOpenChange={(v) => {
            if (!v) setDialog(null);
          }}
          busy={busy}
          onSave={(v: EditValues) =>
            void run(
              () =>
                patchOrder(session, o.id, {
                  ...v,
                  version: o.version,
                  allowShortage: true,
                }),
              t('adminOrders.edit.saved'),
            )
          }
        />
      ) : null}
    </PageBody>
  );
}

function useTimeline(events: readonly OrderEvent[], status: OrderStatus): TimelineItem[] {
  const { t } = useTranslation();
  const reasonLabel = useFailReasonLabel();
  return useMemo(() => {
    const final = ORDER_STATUS_META[status].final;
    return events.map((e, i) => {
      const tags = [
        e.meta?.forced === true ? t('adminOrders.detail.forced') : null,
        Array.isArray(e.meta?.shortage) ? t('adminOrders.detail.shortage') : null,
        e.meta?.auto === true ? t('adminOrders.detail.auto') : null,
      ].filter(Boolean);
      return {
        key: `${String(i)}-${e.to}`,
        state: i === events.length - 1 && !final ? 'current' : 'done',
        title:
          e.from === e.to
            ? e.to === 'FAILED'
              ? t('failed.rescheduledEvent')
              : t('adminOrders.detail.edited')
            : `${ORDER_STATUS_META[e.to].label}${tags.length > 0 ? ` · ${tags.join(', ')}` : ''}`,
        description: [
          e.actorName,
          formatDateTime(e.at),
          // B100: yetkazilmadi — sabab matni (kuryer tanlagan) va izohi.
          e.to === 'FAILED' && e.from !== e.to
            ? reasonLabel({ reason: failReasonOf(e.meta?.failReason) })
            : null,
          typeof e.meta?.rescheduledTo === 'string'
            ? t('failed.planned', { date: formatDay(e.meta.rescheduledTo) })
            : null,
          typeof e.meta?.refunded === 'number'
            ? t('failed.refunded', { amount: formatMoney(e.meta.refunded) })
            : null,
          e.note,
        ]
          .filter(Boolean)
          .join(' · '),
      };
    });
  }, [events, status, t, reasonLabel]);
}

function failReasonOf(v: unknown): FailReason | null {
  return typeof v === 'string' && (FAIL_REASONS as readonly string[]).includes(v)
    ? (v as FailReason)
    : null;
}
