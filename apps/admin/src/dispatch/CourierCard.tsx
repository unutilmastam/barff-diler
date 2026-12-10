import type { DispatchCourier, DispatchOrder, DispatchTrip } from '@barff/shared';
import { Button, DutyDot, Icon, IconButton, Money, StatusBadge, cn } from '@barff/ui';
import { useDroppable } from '@dnd-kit/core';
import { GripVertical, Phone, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { COURIER_DROP_PREFIX, useOrderDrag } from './drag';

const statusTone = {
  FREE: 'bg-success-soft text-success',
  BUSY: 'bg-warning-soft text-warning',
  OFF: 'bg-danger-soft text-danger',
} as const;

/** Kuryer kartasi — buyurtmalarni shu yerga tashlash mumkin (drop zona). Reyslari ichida. */
export function CourierCard({
  courier,
  trips,
  selectedCount,
  canAssign,
  busy,
  onAssignSelected,
  onUnassign,
}: {
  courier: DispatchCourier;
  trips: readonly DispatchTrip[];
  selectedCount: number;
  canAssign: boolean;
  busy: boolean;
  onAssignSelected: () => void;
  onUnassign: (order: DispatchOrder) => void;
}) {
  const { t } = useTranslation();
  const { setNodeRef: dropRef, isOver } = useDroppable({
    id: `${COURIER_DROP_PREFIX}${courier.id}`,
    disabled: !canAssign,
  });
  const status = courier.status ?? 'FREE';
  return (
    <section
      ref={dropRef}
      data-courier={courier.name}
      aria-label={courier.name}
      className={cn(
        'rounded-lg border bg-surface p-3 shadow-xs transition-[border-color,box-shadow,background-color] duration-(--dur)',
        isOver ? 'border-primary bg-primary-soft ring-2 ring-primary-ring' : 'border-border',
        status === 'OFF' && !isOver && 'opacity-80',
      )}
    >
      <header className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-2 [&_svg]:size-5">
          <Icon.Courier aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate font-semibold">{courier.name}</h3>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold',
                statusTone[status],
              )}
            >
              <DutyDot status={status} />
              {t(`ombor.courier.status.${status}`)}
            </span>
          </div>
          <p className="text-xs text-3">
            {[courier.vehicle, t('dispatch.deliveredToday', { count: courier.deliveredToday })]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className="mt-0.5 text-sm text-2 tabular-nums">
            {courier.activeOrders > 0
              ? t('dispatch.load', { orders: courier.activeOrders, packs: courier.activePacks })
              : t('dispatch.noLoad')}
          </p>
        </div>
        {courier.phone ? (
          <a
            href={`tel:${courier.phone}`}
            aria-label={t('dispatch.call', { name: courier.name })}
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-2 hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none [&_svg]:size-5"
          >
            <Phone aria-hidden />
          </a>
        ) : null}
      </header>

      {trips.map((trip, i) => (
        <div key={trip.id} className="mt-3 border-t border-border pt-2">
          <p className="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-2">
            <span>
              {t(`dispatch.trip.${trip.status}`, {
                n: trips.length > 1 ? ` ${String(i + 1)}` : '',
              })}
            </span>
            <span className="font-normal text-3 tabular-nums">
              {t('dispatch.packs', { count: trip.totalPacks })}
            </span>
            {trip.cashToCollect > 0 ? (
              <span className="font-normal text-3">
                {t('dispatch.cash')} <Money value={trip.cashToCollect} short />
              </span>
            ) : null}
          </p>
          <ul className="mt-1 grid grid-cols-[minmax(0,1fr)] gap-1">
            {trip.orders.map((o) => (
              <TripRow
                key={o.id}
                order={o}
                canAssign={canAssign}
                disabled={busy}
                onUnassign={() => {
                  onUnassign(o);
                }}
              />
            ))}
          </ul>
        </div>
      ))}

      {canAssign && selectedCount > 0 ? (
        <Button
          variant="secondary"
          fullWidth
          className="mt-3"
          disabled={busy}
          iconLeft={<Icon.DeliveryTruck aria-hidden />}
          onClick={onAssignSelected}
        >
          {t('dispatch.assignHere', { count: selectedCount })}
        </Button>
      ) : null}
    </section>
  );
}

/** Reysdagi buyurtma: ASSIGNED bo'lsa — boshqa kuryerga sudrash yoki qaytarib olish mumkin. */
function TripRow({
  order,
  canAssign,
  disabled,
  onUnassign,
}: {
  order: DispatchOrder;
  canAssign: boolean;
  disabled: boolean;
  onUnassign: () => void;
}) {
  const { t } = useTranslation();
  const movable = canAssign && order.status === 'ASSIGNED';
  const { handle, setNodeRef, isDragging } = useOrderDrag(order, !movable);
  return (
    <li
      ref={setNodeRef}
      data-trip-order={order.number}
      className={cn(
        'flex min-h-11 items-center gap-2 rounded-md bg-surface-2 pl-2 text-sm',
        isDragging && 'opacity-40',
      )}
    >
      {movable ? (
        <span
          {...handle}
          aria-label={t('dispatch.drag', { number: order.number })}
          className="-ml-2 flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-3 hover:text-1 focus-visible:shadow-ring focus-visible:outline-none"
        >
          <GripVertical aria-hidden className="size-4" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium tabular-nums">{order.number}</span>
        <span className="text-3"> · {order.shopName}</span>
      </span>
      {order.status !== 'ASSIGNED' ? <StatusBadge status={order.status} size="sm" /> : null}
      {movable ? (
        <IconButton
          variant="ghost"
          label={t('dispatch.unassign', { number: order.number })}
          icon={<Undo2 aria-hidden />}
          disabled={disabled}
          onClick={onUnassign}
        />
      ) : (
        <span className="w-2" />
      )}
    </li>
  );
}
