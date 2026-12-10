import { ORDER_STATUS_META, type DispatchOrder } from '@barff/shared';
import { Money, StatusBadge, cn, statusBorderClass } from '@barff/ui';
import { Check, Clock, GripVertical } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useOrderDrag } from './drag';

const slotText = (slot: string) => slot.replace('-', '–');

/**
 * Tayyor buyurtma kartasi: belgilash (checkbox), sudrab kuryerga tashlash, xaritada ko'rsatish.
 * Kechikayotganlari qizil chiziq bilan (docs/02 §4.4).
 */
export function OrderTile({
  order,
  date,
  selected,
  focused,
  canAssign,
  onToggle,
  onFocus,
}: {
  order: DispatchOrder;
  /** Doska kuni — boshqa kunniki bo'lsa sana ko'rsatiladi. */
  date: string;
  selected: boolean;
  focused: boolean;
  canAssign: boolean;
  onToggle: () => void;
  onFocus: () => void;
}) {
  const { t } = useTranslation();
  const { handle, setNodeRef, isDragging } = useOrderDrag(order, !canAssign);
  return (
    <article
      ref={setNodeRef}
      data-order={order.number}
      data-late={order.late || undefined}
      data-selected={selected || undefined}
      className={cn(
        'relative flex items-stretch gap-1 rounded-lg border bg-surface shadow-xs transition-[border-color,box-shadow,opacity] duration-(--dur)',
        selected ? 'border-primary ring-2 ring-primary-ring' : 'border-border',
        focused && !selected && 'border-primary/60',
        'border-l-[3px]',
        statusBorderClass[ORDER_STATUS_META[order.status].tone],
        order.late && 'border-l-danger',
        isDragging && 'opacity-40',
      )}
    >
      {canAssign ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          aria-label={t('dispatch.select', { number: order.number })}
          onClick={onToggle}
          className="flex w-11 shrink-0 items-center justify-center rounded-l-lg focus-visible:shadow-ring focus-visible:outline-none"
        >
          <span
            className={cn(
              'flex size-5 items-center justify-center rounded-sm border-2 transition-colors duration-(--dur) [&_svg]:size-3.5',
              selected ? 'border-primary bg-primary text-on-primary' : 'border-border-strong',
            )}
          >
            {selected ? <Check aria-hidden strokeWidth={3} /> : null}
          </span>
        </button>
      ) : null}
      <button
        type="button"
        onClick={onFocus}
        className={cn(
          'min-w-0 flex-1 py-2.5 text-left focus-visible:shadow-ring focus-visible:outline-none',
          !canAssign && 'pl-3',
        )}
        aria-label={t('dispatch.showOnMap', { number: order.number, shop: order.shopName })}
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="whitespace-nowrap font-semibold tabular-nums">{order.number}</span>
          {order.status !== 'READY' ? <StatusBadge status={order.status} size="sm" /> : null}
          {order.late ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-danger">
              <Clock aria-hidden className="size-3.5" />
              {t('dispatch.late')}
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block truncate text-sm font-medium">{order.shopName}</span>
        <span className="block truncate text-xs text-3">{order.addressText}</span>
        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-2">
          <span className="tabular-nums">
            {order.deliveryDate !== date
              ? `${order.deliveryDate.slice(8)}.${order.deliveryDate.slice(5, 7)} · `
              : ''}
            {slotText(order.deliverySlot)}
          </span>
          <span className="tabular-nums">{t('dispatch.packs', { count: order.totalPacks })}</span>
          <span>{t(`adminOrders.pay.${order.paymentMethod}`)}</span>
          <Money value={order.total} short className="font-semibold text-1" />
        </span>
      </button>
      {canAssign ? (
        <span
          {...handle}
          aria-label={t('dispatch.drag', { number: order.number })}
          className="flex w-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-r-lg text-3 hover:text-1 focus-visible:shadow-ring focus-visible:outline-none active:cursor-grabbing"
        >
          <GripVertical aria-hidden className="size-5" />
        </span>
      ) : null}
    </article>
  );
}
