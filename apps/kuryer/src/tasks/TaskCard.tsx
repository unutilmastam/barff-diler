import { ORDER_STATUS_META, type CourierTask } from '@barff/shared';
import { Icon, Money, StatusBadge, cn, statusBorderClass } from '@barff/ui';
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
      <div className="flex items-center gap-3 rounded-md bg-pay-cash-bg px-3 py-2.5 text-pay-cash">
        <Icon.CashCollect aria-hidden className={size === 'lg' ? 'size-8' : 'size-6'} />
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
      <span
        aria-hidden
        className={cn(
          'grid size-8 shrink-0 place-items-center rounded-sm [&_svg]:size-4.5',
          paid ? 'bg-pay-paid-bg text-pay-paid' : 'bg-pay-credit-bg text-pay-credit',
        )}
      >
        {paid ? <Icon.PaymentPaid /> : <Icon.CreditDebt />}
      </span>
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
  return (
    <Link
      to="/task/$id"
      params={{ id: task.id }}
      className={cn(
        'flex flex-col gap-3 rounded-lg border bg-surface p-4 shadow-xs transition-shadow duration-(--dur) hover:shadow-md focus-visible:shadow-ring focus-visible:outline-none',
        'border-l-[3px]',
        task.late ? 'border-danger' : 'border-border/70',
        !task.late && statusBorderClass[ORDER_STATUS_META[task.status].tone],
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-[11px] font-medium text-3">{task.number}</p>
          <p className="truncate text-[17px] font-semibold tracking-tight text-1">
            {task.shopName}
          </p>
        </div>
        <StatusBadge status={task.status} size="sm" />
      </div>
      <p className="flex items-start gap-1.5 text-sm text-2">
        <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span className="line-clamp-2">{task.addressText}</span>
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span
          className={cn(
            'inline-flex items-center gap-1 font-semibold tabular-nums',
            task.late ? 'text-danger' : 'text-1',
          )}
        >
          <Clock aria-hidden className="size-4" />
          {t('courier.slot', {
            day: dayLabel(task.deliveryDate),
            slot: slotText(task.deliverySlot),
          })}
          {task.late ? ` · ${t('courier.late')}` : ''}
        </span>
        <span className="inline-flex items-center gap-1 text-2">
          <Icon.JuiceCrate aria-hidden className="size-4" />
          {t('courier.packs', { count: task.totalPacks })} ·{' '}
          {t('courier.weight', { kg: task.weightKg })}
        </span>
        {distanceM !== null ? (
          <span className="inline-flex items-center gap-1 text-2">
            <Icon.RouteNavigate aria-hidden className="size-4" />
            {t('courier.distance', { km: kmText(distanceM) })}
          </span>
        ) : null}
      </div>
      <PaymentBlock task={task} />
    </Link>
  );
}
