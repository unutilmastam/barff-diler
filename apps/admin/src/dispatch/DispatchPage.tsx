import { errorMessage, isApiError, useAuth, useSession } from '@barff/core';
import {
  DISPATCH_QUEUE_STATUSES,
  type DispatchBoard,
  type DispatchCourier,
  type DispatchOrder,
} from '@barff/shared';
import {
  DutyDot,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Icon,
  PageBody,
  PageHeader,
  SegmentedControl,
  Sheet,
  Skeleton,
  cn,
  toast,
  useMediaQuery,
} from '@barff/ui';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DISPATCH_KEY, assignOrders, dispatchQuery, tashkentDay, tripsOf, unassign } from './api';
import { CourierCard } from './CourierCard';
import { DispatchMap } from './DispatchMap';
import { COURIER_DROP_PREFIX, isDragData } from './drag';
import { OrderTile } from './OrderTile';

type Day = 'today' | 'tomorrow';
const DAYS: readonly Day[] = ['today', 'tomorrow'];
type Pane = 'orders' | 'map' | 'couriers';

/** Barcha buyurtmalar (navbat + reyslar) — id bo'yicha. */
function ordersById(board: DispatchBoard | undefined): Map<string, DispatchOrder> {
  const m = new Map<string, DispatchOrder>();
  if (!board) return m;
  for (const o of board.queue) m.set(o.id, o);
  for (const tr of board.trips) for (const o of tr.orders) m.set(o.id, o);
  return m;
}

/**
 * Admin → Yetkazish dispetcherligi (B13; docs/02 §4.4, docs/06 `/admin/dispatch`):
 * chapda tayyor buyurtmalar, markazda xarita, o'ngda kuryerlar va reyslar. Buyurtmani kuryerga
 * sudrab tashlash yoki belgilab "Biriktirish". Planshet va telefonda — bo'limlar almashadi.
 */
export function DispatchPage() {
  const { t } = useTranslation();
  const session = useSession();
  const { user } = useAuth();
  const qc = useQueryClient();
  const canAssign = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const wide = useMediaQuery('(min-width: 1280px)');
  const tablet = useMediaQuery('(min-width: 768px)');

  const [day, setDay] = useState<Day>('today');
  const date = tashkentDay(day === 'today' ? 0 : 1);
  const board = useQuery(dispatchQuery(session, date));
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>('orders');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [takeBack, setTakeBack] = useState<DispatchOrder | null>(null);

  const byId = useMemo(() => ordersById(board.data), [board.data]);
  // Yangilanishda yo'qolgan (boshqa xodim biriktirgan) buyurtmalar tanlovdan tushadi.
  const selected = useMemo(
    () => picked.filter((id) => board.data?.queue.some((o) => o.id === id)),
    [picked, board.data],
  );
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const selectedPacks = selected.reduce((n, id) => n + (byId.get(id)?.totalPacks ?? 0), 0);

  const toggle = (id: string) => {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  const assign = useMutation({
    mutationFn: (vars: { courier: DispatchCourier; ids: readonly string[] }) =>
      assignOrders(session, {
        courierId: vars.courier.id,
        orders: vars.ids.flatMap((id) => {
          const o = byId.get(id);
          return o ? [{ id, version: o.version }] : [];
        }),
      }),
    onSuccess: (res, vars) => {
      setPicked((p) => p.filter((id) => !res.assigned.includes(id)));
      setSheetOpen(false);
      if (res.failed.length === 0) {
        toast.success(
          t('dispatch.assigned', { count: res.assigned.length, name: vars.courier.name }),
        );
      } else {
        toast.warning(
          t('dispatch.partial', { ok: res.assigned.length, failed: res.failed.length }),
          { description: res.failed[0]?.message },
        );
      }
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: DISPATCH_KEY }),
  });

  const takeBackM = useMutation({
    mutationFn: (o: DispatchOrder) => unassign(session, o),
    onSuccess: (_r, o) => {
      toast.success(t('dispatch.unassigned', { number: o.number }));
      setTakeBack(null);
    },
    onError: (e) => {
      setTakeBack(null);
      toast.error(
        isApiError(e, 'VERSION_CONFLICT') || isApiError(e, 'INVALID_TRANSITION')
          ? t('dispatch.conflict')
          : errorMessage(t, e),
      );
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: DISPATCH_KEY }),
  });

  const assignTo = (courier: DispatchCourier, ids: readonly string[]) => {
    // Xuddi shu kuryerdagilari tushib qoladi (almashtirish ma'nosiz).
    const list = ids.filter((id) => byId.get(id)?.courierId !== courier.id);
    if (list.length === 0 || assign.isPending) return;
    assign.mutate({ courier, ids: list });
  };

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const onDragStart = (e: DragStartEvent) => {
    const data: unknown = e.active.data.current;
    setDragging(isDragData(data) ? data.orderId : null);
  };
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const data: unknown = e.active.data.current;
    const overId = e.over ? String(e.over.id) : '';
    if (!isDragData(data) || !overId.startsWith(COURIER_DROP_PREFIX)) return;
    const courier = board.data?.couriers.find(
      (c) => c.id === overId.slice(COURIER_DROP_PREFIX.length),
    );
    if (!courier) return;
    // Belgilanganlardan birini sudrasa — hammasi ketadi.
    assignTo(courier, selectedSet.has(data.orderId) ? selected : [data.orderId]);
  };
  const dragCount = dragging ? (selectedSet.has(dragging) ? selected.length : 1) : 0;

  const focusOnMap = (id: string) => {
    setFocusId(id);
    if (!wide && !tablet) setPane('map');
  };

  let content;
  if (board.isPending) {
    content = (
      <div
        className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)] xl:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)_minmax(17rem,21rem)]"
        aria-busy="true"
      >
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className={cn('h-96 w-full', i === 1 && 'hidden xl:block')} />
        ))}
      </div>
    );
  } else if (board.isError) {
    content = (
      <ErrorState
        title={t('dispatch.loadError')}
        description={errorMessage(t, board.error)}
        onRetry={() => void board.refetch()}
        retrying={board.isFetching}
      />
    );
  } else {
    const data = board.data;
    const queue = data.queue.filter((o) => DISPATCH_QUEUE_STATUSES.includes(o.status));
    const lateCount = queue.filter((o) => o.late).length;

    const ordersPane = (
      <section aria-labelledby="dispatch-queue" className="min-w-0">
        <h2 id="dispatch-queue" className="mb-2 flex items-center gap-2 text-sm font-semibold">
          {t('dispatch.queueTitle')}
          <span className="rounded-full bg-surface-3 px-1.5 text-xs tabular-nums">
            {queue.length}
          </span>
          {lateCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-xs text-danger">
              <Clock aria-hidden className="size-3.5" />
              {t('dispatch.lateCount', { count: lateCount })}
            </span>
          ) : null}
        </h2>
        {queue.length === 0 ? (
          <EmptyState
            icon={<Icon.PickList aria-hidden />}
            title={t('dispatch.emptyTitle')}
            description={t('dispatch.emptyText')}
          />
        ) : (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
            {queue.map((o) => (
              <li key={o.id}>
                <OrderTile
                  order={o}
                  date={date}
                  selected={selectedSet.has(o.id)}
                  focused={focusId === o.id}
                  canAssign={canAssign}
                  onToggle={() => {
                    toggle(o.id);
                  }}
                  onFocus={() => {
                    focusOnMap(o.id);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    );

    const couriersPane = (
      <section aria-labelledby="dispatch-couriers" className="min-w-0">
        <h2 id="dispatch-couriers" className="mb-2 flex items-center gap-2 text-sm font-semibold">
          {t('dispatch.couriersTitle')}
          <span className="rounded-full bg-surface-3 px-1.5 text-xs tabular-nums">
            {data.couriers.length}
          </span>
        </h2>
        {data.couriers.length === 0 ? (
          <EmptyState
            icon={<Icon.Courier aria-hidden />}
            title={t('ombor.courier.emptyTitle')}
            description={t('ombor.courier.emptyText')}
          />
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
            {data.couriers.map((c) => (
              <CourierCard
                key={c.id}
                courier={c}
                trips={tripsOf(data, c.id)}
                selectedCount={selected.length}
                canAssign={canAssign}
                busy={assign.isPending || takeBackM.isPending}
                onAssignSelected={() => {
                  assignTo(c, selected);
                }}
                onUnassign={setTakeBack}
              />
            ))}
          </div>
        )}
      </section>
    );

    const map = (
      <DispatchMap
        board={data}
        focusId={focusId}
        onPick={(id) => {
          setFocusId(id);
          if (data.queue.some((o) => o.id === id) && canAssign) toggle(id);
        }}
        className={wide ? 'h-full min-h-96' : 'h-[min(60dvh,32rem)] min-h-80'}
      />
    );

    const scroll = 'xl:max-h-[calc(100dvh-12rem)] xl:overflow-y-auto xl:overscroll-contain xl:pr-1';
    if (wide) {
      content = (
        <div className="grid grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)_minmax(17rem,21rem)] items-start gap-4">
          <div className={scroll}>{ordersPane}</div>
          <div className="sticky top-4 h-[calc(100dvh-12rem)] min-h-96">{map}</div>
          <div className={scroll}>{couriersPane}</div>
        </div>
      );
    } else if (tablet) {
      content = (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)] items-start gap-4">
          <div className="min-w-0 space-y-3">
            <SegmentedControl
              aria-label={t('dispatch.paneLabel')}
              value={pane === 'map' ? 'map' : 'orders'}
              onValueChange={(v) => {
                setPane(v === 'map' ? 'map' : 'orders');
              }}
              items={[
                { value: 'orders', label: t('dispatch.pane.orders') },
                { value: 'map', label: t('dispatch.pane.map') },
              ]}
            />
            {pane === 'map' ? map : ordersPane}
          </div>
          {couriersPane}
        </div>
      );
    } else {
      content = (
        <div className="space-y-3">
          <SegmentedControl
            aria-label={t('dispatch.paneLabel')}
            fullWidth
            value={pane}
            onValueChange={(v) => {
              setPane(v === 'map' ? 'map' : v === 'couriers' ? 'couriers' : 'orders');
            }}
            items={[
              { value: 'orders', label: t('dispatch.pane.orders') },
              { value: 'map', label: t('dispatch.pane.map') },
              { value: 'couriers', label: t('dispatch.pane.couriers') },
            ]}
          />
          {pane === 'map' ? map : pane === 'couriers' ? couriersPane : ordersPane}
        </div>
      );
    }
  }

  const dragged = dragging ? byId.get(dragging) : undefined;

  return (
    <>
      <PageHeader
        title={t('dispatch.title')}
        subtitle={
          board.data
            ? t('dispatch.subtitle', {
                ready: board.data.queue.length,
                trips: board.data.trips.length,
              })
            : null
        }
      />
      <PageBody className="space-y-4 pb-28">
        <SegmentedControl
          aria-label={t('dispatch.dayLabel')}
          value={day}
          onValueChange={(v) => {
            setDay(v === 'tomorrow' ? 'tomorrow' : 'today');
            setPicked([]);
          }}
          items={DAYS.map((d) => ({ value: d, label: t(`ombor.days.${d}`) }))}
        />
        <DndContext
          sensors={sensors}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={() => {
            setDragging(null);
          }}
          accessibility={{
            screenReaderInstructions: { draggable: t('dispatch.dndHint') },
          }}
        >
          {content}
          <DragOverlay dropAnimation={null}>
            {dragged ? (
              <div className="flex items-center gap-2 rounded-lg border border-primary bg-surface px-3 py-2 shadow-lg">
                <Icon.DeliveryTruck aria-hidden className="size-5 text-primary" />
                <span className="font-semibold tabular-nums">{dragged.number}</span>
                {dragCount > 1 ? (
                  <span className="rounded-full bg-primary px-2 text-xs font-bold text-on-primary">
                    +{dragCount - 1}
                  </span>
                ) : null}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </PageBody>

      {canAssign && selected.length > 0 ? (
        <div
          role="region"
          aria-label={t('dispatch.selectionLabel')}
          className="sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom))] [html[data-keyboard]_&]:bottom-0 z-20 mx-auto flex w-full max-w-3xl flex-wrap items-center gap-2 border-t border-border bg-bg-elevated/95 px-4 py-3 shadow-lg backdrop-blur-md md:bottom-0 md:rounded-t-xl md:border-x"
        >
          <p className="min-w-0 basis-full text-sm sm:basis-0 sm:flex-1">
            <span className="font-semibold">
              {t('dispatch.selected', { count: selected.length })}
            </span>
            <span className="text-3"> · {t('dispatch.packs', { count: selectedPacks })}</span>
          </p>
          <Button
            variant="ghost"
            className="ml-auto sm:ml-0"
            iconLeft={<X aria-hidden />}
            onClick={() => {
              setPicked([]);
            }}
          >
            {t('dispatch.clear')}
          </Button>
          <Button
            iconLeft={<Icon.DeliveryTruck aria-hidden />}
            onClick={() => {
              setSheetOpen(true);
            }}
          >
            {t('dispatch.pickCourier')}
          </Button>
        </div>
      ) : null}

      <Sheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={t('dispatch.sheetTitle', { count: selected.length })}
        description={t('dispatch.sheetText')}
      >
        <ul className="grid gap-2" aria-label={t('dispatch.couriersTitle')}>
          {(board.data?.couriers ?? []).map((c) => (
            <li key={c.id}>
              <button
                type="button"
                disabled={assign.isPending}
                onClick={() => {
                  assignTo(c, selected);
                }}
                className="flex min-h-14 w-full items-center gap-3 rounded-lg border border-border bg-surface p-3 text-left hover:border-primary focus-visible:shadow-ring focus-visible:outline-none disabled:opacity-60"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-2 [&_svg]:size-5">
                  <Icon.Courier aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.name}</span>
                  <span className="flex items-center gap-1.5 text-xs text-3">
                    <DutyDot status={c.status ?? 'FREE'} />
                    {t(`ombor.courier.status.${c.status ?? 'FREE'}`)} ·{' '}
                    {c.activeOrders > 0
                      ? t('dispatch.load', { orders: c.activeOrders, packs: c.activePacks })
                      : t('dispatch.noLoad')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>

      <ConfirmDialog
        open={takeBack !== null}
        onOpenChange={(o) => {
          if (!o) setTakeBack(null);
        }}
        title={t('dispatch.takeBackTitle', { number: takeBack?.number ?? '' })}
        description={t('dispatch.takeBackText')}
        confirmLabel={t('dispatch.takeBack')}
        onConfirm={async () => {
          // Xato onError da ko'rsatiladi.
          if (takeBack) await takeBackM.mutateAsync(takeBack).catch(() => undefined);
        }}
      />
    </>
  );
}
