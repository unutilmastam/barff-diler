import type { OrderSummary } from '@barff/shared';
import { Money, ProductThumbs, StatusBadge } from '@barff/ui';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from './format';

/**
 * Buyurtma kartasi (docs/13 §8, namuna dizayn): chapda mahsulot rasmi ("+N" belgisi bilan),
 * magazin nomi va holat belgisi, summa (qalin), raqam va vaqt.
 */
export function OrderCard({ order }: { order: OrderSummary }) {
  const { t } = useTranslation();
  return (
    <Link
      to="/orders/$id"
      params={{ id: order.id }}
      className="group flex min-h-20 items-center gap-3 rounded-lg border border-border/60 bg-surface card-glass p-3 shadow-md transition-[box-shadow,transform] duration-(--dur) hover:shadow-lg focus-visible:shadow-ring focus-visible:outline-none active:scale-[0.99]"
    >
      <ProductThumbs urls={order.thumbs} layout="single" size="lg" className="shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate text-[15px] leading-tight font-bold">{order.shopName}</span>
        <span className="flex items-center justify-between gap-2">
          <Money
            value={order.total}
            className="font-heading text-[16px] leading-tight font-extrabold text-fg"
          />
          <StatusBadge status={order.status} size="sm" className="shrink-0" />
        </span>
        <span className="truncate text-xs text-3 tabular-nums">
          #{order.number.replace(/^[A-Z]+-/, '')} · {formatDateTime(order.createdAt)} ·{' '}
          {t('orders.packs', { count: order.totalPacks })}
        </span>
      </span>
      <ChevronRight
        aria-hidden
        className="size-4.5 shrink-0 text-3 transition-transform duration-(--dur) group-hover:translate-x-0.5"
      />
    </Link>
  );
}
