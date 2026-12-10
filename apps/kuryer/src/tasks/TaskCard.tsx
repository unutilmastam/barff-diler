import { ORDER_STATUS_META, type CourierTask } from '@barff/shared';
import { Icon, IconTile, Money, ProductThumbs, StatusBadge, accentTile, cn } from '@barff/ui';
import { Link } from '@tanstack/react-router';
import { Clock, MapPin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { kmText, slotText, useDayLabel } from './format';

/**
 * Katta to'lov bloki (docs/06 §4): naqd olinadigan bo'lsa — to'q sariq, katta summa; aks holda
 * to'lov turi (kuryer pul olmasligini darhol ko'radi).
 */
export function PaymentBlock({
  task,
  size = 'md',
}: {
  task: Pick<CourierTask, 'cashToCollect' | 'paymentMethod' | 'paymentStatus'>;
  size?: 'md' | 'lg';
}) {
  const { t } = useTranslation();
  if (task.cashToCollect > 0) {
    return (
      <div className="flex items-center gap-3 rounded-md border border-pay-cash/25 bg-pay-cash-bg px-3 py-2.5 text-pay-cash">
        <IconTile tone="orange" shape="circle" size={size === 'lg' ? 'lg' : 'md'}>
          <Icon.CashCollect />
        </IconTile>
        <div className="min-w-0">
          <p className="text-[12px] font-medium">{t('courier.collect')}</p>
          <Money
            value={task.cashToCollect}
            className={cn(
              'block font-heading font-bold tracking-tight tabular-nums',
              size === 'lg' ? 'text-3xl' : 'text-xl',
            )}
          />
        </div>
      </div>
    );
  }
  const paid = task.paymentStatus === 'PAID';
  return (
    <div className={cn('flex items-center gap-3 rounded-md bg-surface-2 px-3 py-2.5')}>
      <IconTile tone={paid ? 'green' : 'blue'} shape="circle" size="sm">
        {paid ? <Icon.PaymentPaid /> : <Icon.CreditDebt />}
      </IconTile>
      <div>
        <p className="text-[12px] text-3">{t('courier.noCash')}</p>
        <p className="text-[15px] font-semibold text-1">
          {paid ? t('courier.paid') : t(`courier.pay.${task.paymentMethod}`)}
        </p>
      </div>
    </div>
  );
}

export function TaskCard({ task, distanceM }: { task: CourierTask; distanceM: number | null }) {
  const { t } = useTranslation();
  const dayLabel = useDayLabel();
  const tone = ORDER_STATUS_META[task.status].tone;
  return (
    <Link
      to="/task/$id"
      params={{ id: task.id }}
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-lg border bg-surface card-glass p-4 shadow-md transition-[box-shadow,transform] duration-(--dur) hover:shadow-lg focus-visible:shadow-ring focus-visible:outline-none active:scale-[0.99]',
        task.late ? 'border-danger/45 ring-1 ring-danger/25' : 'border-border/60',
      )}
    >
      <div className="flex items-center gap-3">
        <IconTile tone={accentTile[tone] ?? 'teal'} size="lg">
          <Icon.DealerShop />
        </IconTile>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="font-heading text-[13px] font-extrabold text-3 tabular-nums">
              #{task.number.replace(/^[A-Z]+-/, '')}
            </p>
            <StatusBadge status={task.status} size="sm" />
          </div>
          <p className="truncate text-[17px] font-bold tracking-tight text-1">{task.shopName}</p>
        </div>
      </div>
      <p className="flex items-start gap-1.5 text-sm text-2">
        <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
        <span className="line-clamp-2">{task.addressText}</span>
      </p>
      <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold tabular-nums [&_svg]:size-3.5',
            task.late ? 'bg-danger-soft text-danger' : 'bg-surface-2 text-1',
          )}
        >
          <Clock aria-hidden />
          {t('courier.slot', {
            day: dayLabel(task.deliveryDate),
            slot: slotText(task.deliverySlot),
          })}
          {task.late ? ` · ${t('courier.late')}` : ''}
        </span>
        {distanceM !== null ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-info-soft px-2.5 py-1 font-semibold text-info [&_svg]:size-3.5">
            <Icon.RouteNavigate aria-hidden />
            {t('courier.distance', { km: kmText(distanceM) })}
          </span>
        ) : null}
      </div>
      <div className="flex items-center gap-3 rounded-md bg-surface-2/70 p-2">
        <ProductThumbs urls={task.thumbs} size="sm" />
        <span className="min-w-0 text-[13px] leading-tight">
          <span className="block font-bold text-1">
            {t('courier.packs', { count: task.totalPacks })}
          </span>
          <span className="text-3">{t('courier.weight', { kg: task.weightKg })}</span>
        </span>
      </div>
      <PaymentBlock task={task} />
    </Link>
  );
}
