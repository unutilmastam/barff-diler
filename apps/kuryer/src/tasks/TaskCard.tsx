import type { CourierTask } from '@barff/shared';
import { Icon, Money, StatusBadge, cn } from '@barff/ui';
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
      <div className="flex items-center gap-3 rounded-lg bg-pay-cash-bg px-3 py-2 text-pay-cash">
        <Icon.CashCollect aria-hidden className={size === 'lg' ? 'size-8' : 'size-6'} />
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wide uppercase">{t('courier.collect')}</p>
          <Money
            value={task.cashToCollect}
            className={cn(
              'block font-heading font-extrabold tabular-nums',
              size === 'lg' ? 'text-3xl' : 'text-2xl',
            )}
          />
        </div>
      </div>
    );
  }
  const paid = task.paymentStatus === 'PAID';
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-lg px-3 py-2',
        paid ? 'bg-pay-paid-bg text-pay-paid' : 'bg-pay-credit-bg text-pay-credit',
      )}
    >
      {paid ? (
        <Icon.PaymentPaid aria-hidden className="size-6" />
      ) : (
        <Icon.CreditDebt aria-hidden className="size-6" />
      )}
      <div>
        <p className="text-xs font-semibold tracking-wide uppercase">{t('courier.noCash')}</p>
        <p className="font-heading text-lg font-bold">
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
        'flex flex-col gap-3 rounded-xl border bg-bg-elevated p-4 shadow-sm transition-shadow duration-(--dur) hover:shadow-md focus-visible:shadow-ring focus-visible:outline-none',
        task.late ? 'border-danger' : 'border-border',
        task.status === 'ON_THE_WAY' && !task.late && 'border-primary',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold text-2">{task.number}</p>
          <p className="truncate font-heading text-lg font-bold text-1">{task.shopName}</p>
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
