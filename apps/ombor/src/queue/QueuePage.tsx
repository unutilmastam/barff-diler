import { errorMessage, pickUzRuName, useCatalogFormat, useSession } from '@barff/core';
import {
  WAREHOUSE_TABS,
  totalUnits,
  WAREHOUSE_TAB_STATUSES,
  type PickListLine,
  type WarehouseOrderCard,
  type WarehouseTab,
} from '@barff/shared';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  PageBody,
  PageHeader,
  ProductArt,
  SegmentedControl,
  Skeleton,
  StatusBadge,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  ProductThumbs,
  buttonClass,
  cn,
  tileToneClass,
  toast,
  type TileTone,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronDown, Clock, FileText, Info, Play, RotateCcw, UserRoundCog } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useInvoiceSheet } from './useInvoiceSheet';
import { dayOf, pickListQuery, queueQuery, tashkentDay, type DayFilter } from './api';
import { CourierSheet, type CourierTarget } from './CourierSheet';
import { slotText, useDayLabel } from './format';
import { StartPickButton } from './StartPickButton';
import { useOrderTransition } from './useOrderTransition';

const DAYS: readonly DayFilter[] = ['today', 'tomorrow', 'all'];

/** Ombor → Navbat (docs/06 Ombor, B12): yig'ish · tayyor · kuryerda, kunlik jami. */
export function QueuePage() {
  const { t } = useTranslation();
  const session = useSession();
  const [day, setDay] = useState<DayFilter>('all');
  const [tab, setTab] = useState<WarehouseTab>('pick');
  const [courierFor, setCourierFor] = useState<CourierTarget | null>(null);
  const queue = useQuery(queueQuery(session, day));
  const items = queue.data?.items ?? [];

  const byTab = (k: WarehouseTab) =>
    items.filter((o) => WAREHOUSE_TAB_STATUSES[k].includes(o.status));

  let body;
  if (queue.isPending) {
    body = (
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-44 w-full" />
        ))}
      </div>
    );
  } else if (queue.isError) {
    body = (
      <ErrorState
        title={t('ombor.loadError')}
        description={errorMessage(t, queue.error)}
        onRetry={() => void queue.refetch()}
        retrying={queue.isFetching}
      />
    );
  } else {
    body = (
      <Tabs
        value={tab}
        onValueChange={(v) => {
          const next = WAREHOUSE_TABS.find((k) => k === v);
          if (next) setTab(next);
        }}
      >
        <TabsList
          aria-label={t('ombor.tabsLabel')}
          className="grid w-full grid-cols-3 gap-2.5 overflow-visible border-0"
        >
          {WAREHOUSE_TABS.map((k) => (
            <TabsTrigger
              key={k}
              value={k}
              className={cn(
                'ui-qtile h-auto min-h-24 flex-col justify-center gap-2 rounded-lg border border-border bg-surface px-1 py-3 shadow-md after:hidden',
                'text-2 transition-[background-color,box-shadow,transform,border-color] active:scale-[0.97]',
                'data-[state=active]:-translate-y-0.5 data-[state=active]:font-bold data-[state=active]:shadow-lg',
                TAB_TILE[k].active,
              )}
            >
              <span
                data-tone={TAB_TILE[k].tile}
                className={cn(
                  'ui-nicon grid size-12 place-items-center rounded-full font-heading text-[20px] leading-none font-extrabold tabular-nums ring-4',
                  tileToneClass[TAB_TILE[k].tile],
                  TAB_TILE[k].ring,
                )}
              >
                {byTab(k).length}
              </span>
              <span className="text-[13px] leading-tight font-semibold">{t(`ombor.tab.${k}`)}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        {WAREHOUSE_TABS.map((k) => {
          const list = byTab(k);
          return (
            <TabsContent key={k} value={k} className="pt-3">
              {list.length === 0 ? (
                <EmptyState
                  icon={<Icon.PickList aria-hidden />}
                  title={t(`ombor.empty.${k}`)}
                  description={t('ombor.emptyText')}
                />
              ) : (
                <ul className="stagger grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {list.map((o) => (
                    <li key={o.id} className="min-w-0">
                      <QueueCard order={o} onCourier={setCourierFor} />
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>
          );
        })}
      </Tabs>
    );
  }

  return (
    <>
      <PageHeader
        title={t('ombor.title')}
        subtitle={queue.data ? t('ombor.subtitle', { count: byTab('pick').length }) : null}
      />
      <PageBody className="space-y-4">
        <SegmentedControl
          aria-label={t('ombor.dayLabel')}
          value={day}
          onValueChange={(v) => {
            const next = DAYS.find((d) => d === v);
            if (next) setDay(next);
          }}
          items={DAYS.map((d) => ({ value: d, label: t(`ombor.days.${d}`) }))}
        />
        {queue.data?.requireAdminConfirmation ? (
          <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-sm text-info">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t('ombor.adminGate')}
          </p>
        ) : null}
        <PickListPanel date={dayOf(day) ?? tashkentDay(0)} />
        {body}
      </PageBody>
      <CourierSheet
        order={courierFor}
        onClose={() => {
          setCourierFor(null);
        }}
      />
    </>
  );
}

/** Navbat bo'limlari — namuna dizayn: shisha plitka, raqam yaltiroq rangli doira ichida. */
const TAB_TILE: Record<WarehouseTab, { tile: TileTone; ring: string; active: string }> = {
  pick: {
    tile: 'orange',
    ring: 'ring-st-picking-bg',
    active:
      'data-[state=active]:border-st-picking/50 data-[state=active]:bg-st-picking-bg data-[state=active]:text-st-picking!',
  },
  ready: {
    tile: 'purple',
    ring: 'ring-st-ready-bg',
    active:
      'data-[state=active]:border-st-ready/50 data-[state=active]:bg-st-ready-bg data-[state=active]:text-st-ready!',
  },
  handed: {
    tile: 'green',
    ring: 'ring-st-way-bg',
    active:
      'data-[state=active]:border-st-way/50 data-[state=active]:bg-st-way-bg data-[state=active]:text-st-way!',
  },
};

/* ------------------------------------------------------------------ karta */

function QueueCard({
  order,
  onCourier,
}: {
  order: WarehouseOrderCard;
  onCourier: (o: CourierTarget) => void;
}) {
  const { t } = useTranslation();
  const dayLabel = useDayLabel();
  const picking = order.status === 'PICKING' || order.status === 'PICK_ISSUE';
  const progress = order.lines > 0 ? Math.round((order.pickedLines / order.lines) * 100) : 0;

  return (
    <article
      data-order-card={order.id}
      data-late={order.late || undefined}
      className={cn(
        'flex h-full min-w-0 flex-col rounded-lg border border-border bg-surface p-4 shadow-md',
        order.status === 'PICK_ISSUE' && 'border-st-issue/60 bg-st-issue-bg/40',
        order.late && 'border-danger/45 ring-1 ring-danger/25',
      )}
    >
      <Link
        to="/pick/$id"
        params={{ id: order.id }}
        className="-m-1 block rounded-md p-1 focus-visible:shadow-ring focus-visible:outline-none"
      >
        <div className="flex items-start justify-between gap-2">
          <span className="font-heading text-[17px] font-extrabold tracking-tight text-1 tabular-nums">
            #{order.number.replace(/^[A-Z]+-/, '')}
          </span>
          <StatusBadge status={order.status} size="sm" />
        </div>
        <div className="mt-2 flex items-center gap-3">
          <ProductThumbs
            urls={order.thumbs}
            extra={order.thumbs.length ? Math.max(0, order.lines - order.thumbs.length) : 0}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[16px] leading-tight font-bold text-1">{order.shopName}</p>
            <p className="mt-0.5 truncate text-sm text-2">{order.addressText}</p>
          </div>
        </div>
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span
          className={cn(
            'inline-flex items-center gap-1',
            order.late ? 'font-semibold text-danger' : 'text-2',
          )}
        >
          <Clock aria-hidden className="size-4" />
          {dayLabel(order.deliveryDate)} · {slotText(order.deliverySlot)}
          {order.late ? ` · ${t('ombor.late')}` : ''}
        </span>
        <span className="font-semibold tabular-nums">
          {t('ombor.packs', { count: order.totalPacks })}
        </span>
        <span className="text-3">{t('ombor.lines', { count: order.lines })}</span>
      </div>
      {picking ? (
        <div className="mt-2">
          <div className="flex justify-between text-xs text-3">
            <span>{t('ombor.progress')}</span>
            <span className="tabular-nums">
              {order.pickedLines} / {order.lines}
            </span>
          </div>
          <div
            className="mt-1 h-2 overflow-hidden rounded-full bg-surface-3"
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t('ombor.progress')}
          >
            <div className="h-full rounded-full bg-grad-orange" style={{ width: `${progress}%` }} />
          </div>
        </div>
      ) : null}
      {order.courier ? (
        <p className="mt-2 inline-flex items-center gap-1 text-sm text-2">
          <Icon.Courier aria-hidden className="size-4" />
          {order.courier.name}
        </p>
      ) : null}
      {order.comment ? (
        <p className="mt-2 line-clamp-2 rounded-md bg-surface-2 px-2 py-1 text-xs text-2">
          {order.comment}
        </p>
      ) : null}
      <div className="mt-auto pt-3">
        <CardActions order={order} onCourier={onCourier} />
      </div>
    </article>
  );
}

function CardActions({
  order,
  onCourier,
}: {
  order: WarehouseOrderCard;
  onCourier: (o: CourierTarget) => void;
}) {
  const { t } = useTranslation();
  const invoiceSheet = useInvoiceSheet();
  const [confirmBack, setConfirmBack] = useState(false);
  const can = (s: WarehouseOrderCard['status']) => order.allowedTransitions.includes(s);
  const back = useOrderTransition({
    onSuccess: () => {
      toast.success(t('ombor.backDone'));
    },
  });
  const invoice = (
    <IconButton
      variant="secondary"
      label={t('ombor.invoice')}
      icon={<FileText aria-hidden />}
      onClick={() => {
        invoiceSheet.open(order.id, order.number);
      }}
    />
  );

  switch (order.status) {
    case 'NEW':
    case 'CONFIRMED':
      return can('PICKING') ? <StartPickButton order={order} fullWidth /> : null;
    case 'PICKING':
    case 'PICK_ISSUE':
      return (
        <Link
          to="/pick/$id"
          params={{ id: order.id }}
          className={buttonClass(
            'primary',
            'md',
            true,
            order.status === 'PICKING' ? 'picking' : 'issue',
          )}
        >
          <Play aria-hidden className="size-4.5 fill-current" />
          {order.status === 'PICKING' ? t('ombor.continue') : t('ombor.openIssue')}
        </Link>
      );
    case 'READY':
      return (
        <div className="flex gap-2">
          {can('ASSIGNED') ? (
            <Button
              fullWidth
              tone="assigned"
              iconLeft={<Icon.DeliveryTruck aria-hidden />}
              onClick={() => {
                onCourier(order);
              }}
            >
              {t('ombor.giveCourier')}
            </Button>
          ) : null}
          {invoice}
          {invoiceSheet.sheet}
        </div>
      );
    case 'FAILED': {
      // B101: admin yoki agent qayta yubormaguncha "Tayyor" yo'q (server ham tekshiradi).
      const day = order.lastEvent?.rescheduledTo;
      return can('READY') && day ? (
        <Button
          fullWidth
          tone="ready"
          loading={back.isPending}
          iconLeft={<RotateCcw aria-hidden />}
          onClick={() => {
            back.mutate({ order, body: { to: 'READY' } });
          }}
        >
          {t('ombor.failedReady', { date: `${day.slice(8, 10)}.${day.slice(5, 7)}` })}
        </Button>
      ) : (
        <p className="flex min-h-11 items-center gap-2 rounded-md bg-warning-soft px-3 text-sm font-medium text-1">
          <Clock aria-hidden className="size-4.5 shrink-0 text-warning" />
          {t('ombor.failedWait')}
        </p>
      );
    }
    case 'ASSIGNED':
      return (
        <div className="flex flex-wrap gap-2">
          {can('ASSIGNED') ? (
            <Button
              className="flex-1"
              variant="secondary"
              iconLeft={<UserRoundCog aria-hidden />}
              onClick={() => {
                onCourier(order);
              }}
            >
              {t('ombor.swapCourier')}
            </Button>
          ) : null}
          {can('READY') ? (
            <Button
              className="flex-1"
              variant="ghost"
              iconLeft={<RotateCcw aria-hidden />}
              onClick={() => {
                setConfirmBack(true);
              }}
            >
              {t('ombor.takeBack')}
            </Button>
          ) : null}
          {/* B44: kuryerga qog'oz nakladnoy — biriktirilgandan keyin ham. */}
          {invoice}
          {invoiceSheet.sheet}
          <ConfirmDialog
            open={confirmBack}
            onOpenChange={setConfirmBack}
            title={t('ombor.takeBackTitle', { number: order.number })}
            description={t('ombor.takeBackText')}
            confirmLabel={t('ombor.takeBack')}
            onConfirm={async () => {
              await back.mutateAsync({ order, body: { to: 'READY' } });
            }}
          />
        </div>
      );
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ kunlik jami */

function PickListPanel({ date }: { date: string }) {
  const { t, i18n } = useTranslation();
  const session = useSession();
  const dayLabel = useDayLabel();
  const [open, setOpen] = useState(false);
  const q = useQuery({ ...pickListQuery(session, date), enabled: open });

  let content = null;
  if (open) {
    if (q.isPending) {
      content = (
        <div className="grid gap-2 p-3" aria-busy="true">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      );
    } else if (q.isError) {
      content = (
        <ErrorState
          title={t('ombor.pickList.loadError')}
          description={errorMessage(t, q.error)}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        />
      );
    } else if (q.data.lines.length === 0) {
      content = (
        <EmptyState icon={<Icon.StockLevel aria-hidden />} title={t('ombor.pickList.empty')} />
      );
    } else {
      content = (
        <ul className="divide-y divide-border px-3 pb-2">
          {q.data.lines.map((l) => (
            <PickListRow key={l.productId} line={l} lang={i18n.language} />
          ))}
        </ul>
      );
    }
  }

  return (
    <section
      className="rounded-lg border border-border bg-surface"
      aria-label={t('ombor.pickList.title')}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
        }}
        className="flex min-h-14 w-full items-center gap-3 rounded-lg px-3 text-left focus-visible:shadow-ring focus-visible:outline-none"
      >
        <Icon.StockLevel aria-hidden className="size-5 text-primary" />
        <span className="flex-1">
          <span className="block font-semibold">
            {t('ombor.pickList.title')} · {dayLabel(date)}
          </span>
          {q.data ? (
            <span className="block text-xs text-3">
              {t('ombor.pickList.summary', { packs: q.data.totalPacks, orders: q.data.orders })}
            </span>
          ) : (
            <span className="block text-xs text-3">{t('ombor.pickList.hint')}</span>
          )}
        </span>
        <ChevronDown
          aria-hidden
          className={cn('size-5 text-3 transition-transform', open && 'rotate-180')}
        />
      </button>
      {content}
    </section>
  );
}

function PickListRow({ line, lang }: { line: PickListLine; lang: string }) {
  const { t } = useTranslation();
  const fmt = useCatalogFormat();
  const need = totalUnits(line.packs, line.loose, line.packSize);
  const short = line.available < 0 || line.onHand < need;
  return (
    <li className="flex items-center gap-3 py-2">
      <ProductArt src={line.imageUrl} alt="" flavor={line.flavor} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{pickUzRuName(line.name, lang)}</p>
        <p className="text-xs text-3">
          {fmt.volume(line.volumeMl, line.measureUnit)} ·{' '}
          {t('ombor.pickList.orders', { count: line.orders })}
          {short ? (
            <span className="ml-1 font-semibold text-danger">
              · {t('ombor.pickList.onHand', { qty: fmt.units(line.onHand, line.packSize) })}
            </span>
          ) : null}
        </p>
      </div>
      {line.location ? (
        <span className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-xs font-semibold text-2">
          {line.location}
        </span>
      ) : null}
      <span className="min-w-16 text-right font-heading text-xl font-bold tabular-nums">
        {line.packs}
        <small className="ml-1 text-xs font-normal text-3">{t('ombor.packUnit')}</small>
        {line.loose > 0 ? (
          <small className="block text-xs font-semibold text-2">
            + {t('units.pcs', { count: line.loose })}
          </small>
        ) : null}
      </span>
    </li>
  );
}
