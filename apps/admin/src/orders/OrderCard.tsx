import { ORDER_STATUS_META, formatMoney, type AdminOrderCard } from '@barff/shared';
import { Icon, StatusBadge, cn, statusBorderClass } from '@barff/ui';
import { Link } from '@tanstack/react-router';
import { MapPinOff, NotebookPen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDay } from './format';
import { useLastEventText } from './lastEvent';

export function OrderCard({ order, fresh }: { order: AdminOrderCard; fresh: boolean }) {
  const { t } = useTranslation();
  const last = useLastEventText()(order.lastEvent);
  return (
    <Link
      to="/orders/$id"
      params={{ id: order.id }}
      data-order-card={order.id}
      className={cn(
        'block rounded-md border border-l-[3px] border-border/70 bg-surface p-3 shadow-xs',
        statusBorderClass[ORDER_STATUS_META[order.status].tone],
        'transition-[box-shadow,background-color,border-color] duration-(--dur-slow)',
        'hover:border-border hover:shadow-md focus-visible:shadow-ring focus-visible:outline-none',
        fresh && 'border-primary bg-primary-soft shadow-md',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-[11px] font-medium text-3">{order.number}</span>
        {order.status === 'PICK_ISSUE' || order.status === 'FAILED' ? (
          <StatusBadge status={order.status} size="sm" />
        ) : null}
      </div>
      <p className="mt-1 truncate text-[15px] font-semibold text-1">{order.shopName}</p>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-[15px] font-semibold whitespace-nowrap tabular-nums">
          {formatMoney(order.total)}
        </span>
        <span className="text-xs whitespace-nowrap text-3">
          {t('adminOrders.packs', { count: order.totalPacks })}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-2">
        {order.source === 'LEDGER' ? (
          <span className="inline-flex items-center gap-1 font-semibold text-warning">
            <NotebookPen aria-hidden className="size-3.5" />
            {t('ledger.badge')} · {formatDay(order.deliveryDate)}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1">
            <Icon.DeliveryTruck aria-hidden className="size-3.5" />
            {formatDay(order.deliveryDate)} · {order.deliverySlot.replace('-', '–')}
          </span>
        )}
        <span>{t(`adminOrders.pay.${order.paymentMethod}`)}</span>
        {order.farFromShop ? (
          <span className="inline-flex items-center gap-1 font-semibold text-warning">
            <MapPinOff aria-hidden className="size-3.5" />
            {t('adminOrders.farFromShop')}
          </span>
        ) : null}
      </div>
      {order.agent ? (
        <p className="mt-1 truncate text-xs text-3">{order.agent.name.replace(/^MOCK\s+/, '')}</p>
      ) : null}
      {last ? (
        <p className="mt-2 truncate border-t border-border/70 pt-2 text-xs text-3">{last}</p>
      ) : null}
    </Link>
  );
}
