import {
  BonusTag,
  errorMessage,
  itemKey,
  OrderDocuments,
  useCatalogFormat,
  useSession,
} from '@barff/core';
import { FAIL_REASONS, formatMoney, type CourierTaskDetail, type FailReason } from '@barff/shared';
import {
  Button,
  Card,
  ErrorState,
  Icon,
  MapView,
  Money,
  NavigateButton,
  PageBody,
  PageHeader,
  Skeleton,
  StatusBadge,
  SwipeToConfirm,
  buttonClass,
  cn,
  haptic,
  toast,
  type MapViewLabels,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Clock, MapPin, MessageSquareText, Phone } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { taskQuery, tasksQuery } from './api';
import { DeliveryReceiptButton } from './DeliveryReceiptButton';
import { FailSheet } from './FailSheet';
import { dateTimeText, slotText, telHref, useDayLabel } from './format';
import { OnDutyPrompt } from './Duty';
import { useCourierTransition, useParamId } from './hooks';
import { PaymentBlock } from './TaskCard';

const MAPS_KEY: string | undefined = import.meta.env.VITE_YANDEX_MAPS_KEY?.trim()
  ? import.meta.env.VITE_YANDEX_MAPS_KEY
  : undefined;

function failReasonOf(v: string | null): FailReason | undefined {
  return FAIL_REASONS.find((r) => r === v);
}

/** Kuryer → Topshiriq (docs/06 §4): xarita, to'lov, yuk; qabul → navigator → topshirish. */
export function TaskPage() {
  const { t } = useTranslation();
  const session = useSession();
  const id = useParamId();
  const q = useQuery(taskQuery(session, id));

  const back = (
    <Link to="/" aria-label={t('courier.back')} className={buttonClass('ghost', 'sm')}>
      <ArrowLeft aria-hidden className="size-5" />
    </Link>
  );

  if (q.isPending) {
    return (
      <>
        <PageHeader title={t('courier.title')} leading={back} />
        <PageBody>
          <div className="flex flex-col gap-3" aria-busy="true">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-44 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        </PageBody>
      </>
    );
  }
  if (q.isError) {
    return (
      <>
        <PageHeader title={t('courier.title')} leading={back} />
        <PageBody>
          <ErrorState
            title={t('courier.detailError')}
            description={errorMessage(t, q.error)}
            onRetry={() => void q.refetch()}
            retrying={q.isFetching}
          />
        </PageBody>
      </>
    );
  }
  return <TaskView task={q.data} back={back} />;
}

function TaskView({ task, back }: { task: CourierTaskDetail; back: React.ReactNode }) {
  const { t } = useTranslation();
  const fmt = useCatalogFormat();
  const session = useSession();
  const navigate = useNavigate();
  const dayLabel = useDayLabel();
  const list = useQuery(tasksQuery(session));
  const [failOpen, setFailOpen] = useState(false);
  // «Dam» da buyurtma ko'rinadi, lekin qabul qilib bo'lmaydi (SAVOLLAR #97).
  const offDuty = list.data?.courierStatus === 'OFF';

  const move = useCourierTransition({
    onSuccess: ({ body }) => {
      haptic(30);
      toast.success(body.to === 'ON_THE_WAY' ? t('courier.departed') : t('courier.accepted'));
    },
  });

  const point = task.lat !== null && task.lng !== null ? { lat: task.lat, lng: task.lng } : null;
  const can = (s: CourierTaskDetail['status']) => task.allowedTransitions.includes(s);
  const receiptEnabled = list.data?.config.receiptEnabled ?? false;
  const mapLabels: Partial<MapViewLabels> = {
    unavailableTitle: t('shops.map.unavailableTitle'),
    noKeyText: t('shops.map.noKeyText'),
    failedText: t('shops.map.failedText'),
    retry: t('common.retry'),
  };

  const navigateBtn = point ? (
    <NavigateButton to={{ lat: point.lat, lon: point.lng }} requireNavigator size="lg" fullWidth>
      {t('courier.navigate')}
    </NavigateButton>
  ) : null;

  return (
    <>
      <PageHeader title={task.number} subtitle={task.shopName} leading={back} />
      <PageBody>
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <StatusBadge status={task.status} />
            <span
              className={
                task.late
                  ? 'inline-flex items-center gap-1 text-sm font-semibold text-danger'
                  : 'inline-flex items-center gap-1 text-sm font-semibold text-1'
              }
            >
              <Clock aria-hidden className="size-4" />
              {t('courier.slot', {
                day: dayLabel(task.deliveryDate),
                slot: slotText(task.deliverySlot),
              })}
              {task.late ? ` · ${t('courier.late')}` : ''}
            </span>
          </div>

          <PaymentBlock task={task} size="lg" />

          <Card className="flex flex-col gap-3">
            <div>
              <p className="font-heading text-lg font-bold text-1">{task.shopName}</p>
              <p className="text-sm text-2">{task.ownerFullName}</p>
            </div>
            <p className="flex items-start gap-1.5 text-sm text-1">
              <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-3" />
              {task.addressText}
            </p>
            {task.landmark ? (
              <p className="text-sm text-2">{t('courier.landmark', { text: task.landmark })}</p>
            ) : null}
            {point ? (
              <MapView
                apiKey={MAPS_KEY}
                center={point}
                zoom={16}
                interactive={false}
                markers={[{ id: task.id, ...point, label: task.shopName }]}
                labels={mapLabels}
                className="h-44 overflow-hidden rounded-md"
              />
            ) : (
              <p className="rounded-md bg-warning-soft p-2 text-sm text-warning">
                {t('courier.noLocation')}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <a
                href={telHref(task.ownerPhone)}
                className={cn(buttonClass('secondary', 'md', true), 'min-w-0')}
                aria-label={t('courier.callShop')}
              >
                <Phone aria-hidden className="size-4 shrink-0" />
                <span className="truncate">{t('courier.call')}</span>
              </a>
              {task.agentPhone ? (
                <a
                  href={telHref(task.agentPhone)}
                  className={cn(buttonClass('ghost', 'md', true), 'min-w-0')}
                  aria-label={t('courier.callAgent')}
                >
                  <Phone aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">
                    {t('courier.agent', { name: task.agentName ?? '' })}
                  </span>
                </a>
              ) : null}
            </div>
          </Card>

          <Card className="flex flex-col gap-2">
            <p className="flex items-center justify-between text-[13px] font-medium text-3">
              <span>{t('courier.items')}</span>
              <span className="tabular-nums">
                {t('courier.packs', { count: task.totalPacks })} ·{' '}
                {t('courier.weight', { kg: task.weightKg })}
              </span>
            </p>
            <ul className="divide-y divide-border">
              {task.items.map((it) => (
                <li key={itemKey(it)} className="flex items-center gap-3 py-2">
                  <img
                    src={it.imageUrl}
                    alt=""
                    loading="lazy"
                    className="size-10 shrink-0 rounded-md bg-surface-2 object-contain"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-1">{it.name}</p>
                    <p className="text-xs text-3">
                      {fmt.volume(it.volumeMl, it.measureUnit)} × {it.packSize} ·{' '}
                      {it.isBonus === true ? <BonusTag /> : <Money value={it.unitPrice} />}
                    </p>
                  </div>
                  <span className="font-heading text-lg font-bold tabular-nums text-1">
                    {fmt.qty(it.qtyPacks, it.qtyLoose)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="flex justify-between border-t border-border pt-2 text-sm font-semibold">
              <span className="text-2">{t('courier.collectTotal')}</span>
              <Money value={task.total} />
            </p>
          </Card>

          {task.comment ? (
            <Card className="flex items-start gap-2 text-sm text-1">
              <MessageSquareText aria-hidden className="mt-0.5 size-4 shrink-0 text-3" />
              <span>
                <span className="text-3">{t('courier.comment')}: </span>
                {task.comment}
              </span>
            </Card>
          ) : null}

          {/* B44/B45: ombor nakladnoyi va cheklar — PDF, printer, rasm. */}
          <OrderDocuments orderId={task.id} number={task.number} phone={task.ownerPhone} />

          {task.status === 'DELIVERED' || task.status === 'FAILED' ? (
            <Card className="flex flex-col gap-3">
              <p
                className={
                  task.status === 'DELIVERED'
                    ? 'flex items-center gap-2 font-heading text-lg font-bold text-success'
                    : 'flex items-center gap-2 font-heading text-lg font-bold text-danger'
                }
              >
                {task.status === 'DELIVERED' ? (
                  <Icon.OrderReady aria-hidden className="size-6" />
                ) : (
                  <Icon.FailedDelivery aria-hidden className="size-6" />
                )}
                {t(`courier.done.${task.status}`)}
                {task.deliveredAt ? (
                  <span className="text-sm font-normal text-2">
                    {dateTimeText(task.deliveredAt)}
                  </span>
                ) : null}
              </p>
              {task.status === 'FAILED' && task.failReason ? (
                <p className="text-sm text-2">
                  {failReasonOf(task.failReason)
                    ? t(`courier.failSheet.reasons.${failReasonOf(task.failReason) ?? 'OTHER'}`)
                    : task.failReason}
                </p>
              ) : null}
              {task.status === 'DELIVERED' && task.cashCollected !== null ? (
                <p className="text-sm font-semibold text-1">
                  {t('courier.doneCash', { sum: formatMoney(task.cashCollected) })}
                </p>
              ) : null}
              {task.status === 'DELIVERED' && receiptEnabled ? (
                <DeliveryReceiptButton orderId={task.id} phone={task.ownerPhone} />
              ) : null}
            </Card>
          ) : null}
        </div>

        {/* Pastki harakat paneli (bosh barmoq zonasi, safe-area bilan). */}
        {task.status === 'ASSIGNED' ||
        task.status === 'ACCEPTED' ||
        task.status === 'ON_THE_WAY' ? (
          <div className="sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom))] [html[data-keyboard]_&]:bottom-0 z-20 -mx-4 mt-4 border-t border-border bg-bg-elevated px-4 py-3">
            <div className="mx-auto flex w-full max-w-2xl flex-col gap-2">
              {task.status === 'ASSIGNED' && offDuty ? (
                <OnDutyPrompt consent={list.data?.trackingConsent ?? false} />
              ) : null}
              {task.status === 'ASSIGNED' && !offDuty && (can('ACCEPTED') || can('ON_THE_WAY')) ? (
                <SwipeToConfirm
                  label={can('ON_THE_WAY') ? t('courier.acceptGo') : t('courier.accept')}
                  hint={t('courier.acceptHint')}
                  tone={can('ON_THE_WAY') ? 'way' : 'accepted'}
                  loading={move.isPending}
                  onConfirm={() =>
                    move
                      .mutateAsync({
                        order: task,
                        body: { to: can('ON_THE_WAY') ? 'ON_THE_WAY' : 'ACCEPTED' },
                      })
                      .then(() => undefined)
                      .catch(() => undefined)
                  }
                />
              ) : null}
              {task.status === 'ACCEPTED' ? (
                <>
                  {navigateBtn}
                  {can('ON_THE_WAY') ? (
                    <Button
                      tone="way"
                      size="lg"
                      fullWidth
                      loading={move.isPending}
                      iconLeft={<Icon.DeliveryTruck aria-hidden className="size-5" />}
                      onClick={() => {
                        move.mutate({ order: task, body: { to: 'ON_THE_WAY' } });
                      }}
                    >
                      {t('courier.depart')}
                    </Button>
                  ) : null}
                </>
              ) : null}
              {task.status === 'ON_THE_WAY' ? (
                <>
                  {navigateBtn}
                  <div className="grid grid-cols-[2fr_1fr] gap-2">
                    {can('DELIVERED') ? (
                      <Link
                        to="/task/$id/deliver"
                        params={{ id: task.id }}
                        className={buttonClass('primary', 'lg', true, 'done')}
                      >
                        <Icon.PaymentPaid aria-hidden className="size-5" />
                        {t('courier.deliver')}
                      </Link>
                    ) : null}
                    {can('FAILED') ? (
                      <Button
                        variant="danger"
                        size="lg"
                        fullWidth
                        onClick={() => {
                          setFailOpen(true);
                        }}
                      >
                        {t('courier.fail')}
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </PageBody>

      <FailSheet
        order={task}
        open={failOpen}
        onClose={() => {
          setFailOpen(false);
        }}
        onDone={() => {
          setFailOpen(false);
          void navigate({ to: '/' });
        }}
      />
    </>
  );
}
