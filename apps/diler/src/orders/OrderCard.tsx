import { ORDER_STATUS_META, type OrderSummary } from '@barff/shared';
import { Money, StatusBadge, cn, statusBorderClass } from '@barff/ui';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from './format';

/** Buyurtma kartasi (docs/13 §8): raqam, magazin, summa, holat, vaqt. */
export function OrderCard({ order }: { order: OrderSummary }) {
  const { t } = useTranslation();
  return (
    <Link
      to="/orders/$id"
      params={{ id: order.id }}
      className={cn(
        'flex min-h-16 flex-col gap-1 rounded-lg border border-l-[3px] border-border bg-surface p-3 transition-colors duration-(--dur) hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none',
        statusBorderClass[ORDER_STATUS_META[order.status].tone],
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="truncate font-semibold">{order.shopName}</span>
        <StatusBadge status={order.status} size="sm" />
      </span>
      <span className="flex items-baseline justify-between gap-2 text-sm text-2">
        <span className="tabular-nums">
          {order.number} · {formatDateTime(order.createdAt)}
        </span>
        <span className="text-right">
          <Money value={order.total} className="font-bold text-fg" />
          <span className="sr-only"> · {t('orders.packs', { count: order.totalPacks })}</span>
        </span>
      </span>
    </Link>
  );
}
