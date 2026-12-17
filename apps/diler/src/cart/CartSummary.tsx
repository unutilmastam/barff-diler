import { useCatalogFormat } from '@barff/core';
import { formatMoney } from '@barff/shared';
import { Button, ConfirmDialog, Money, cn, toast } from '@barff/ui';
import { useNavigate } from '@tanstack/react-router';
import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLedgerMode } from '../orders/ledger-mode';
import { missingToMinimum, useCartStore, type CartTotals } from './store';

/** Savat pasti (docs/13 §4): jami, minimal summa progressi, tozalash, rasmiylashtirish. */
export function CartSummary({
  totals,
  minOrderAmount,
  className,
}: {
  totals: CartTotals;
  minOrderAmount: number | null;
  className?: string;
}) {
  const { t } = useTranslation();
  const f = useCatalogFormat();
  const clear = useCartStore((s) => s.clear);
  const navigate = useNavigate();
  // B71: daftar rejimida minimal summa talab qilinmaydi (eski savdo).
  const ledger = useLedgerMode();
  const missing = ledger ? 0 : missingToMinimum(totals.sum, minOrderAmount);
  const pct =
    minOrderAmount && minOrderAmount > 0
      ? Math.min(100, Math.round((totals.sum / minOrderAmount) * 100))
      : 100;

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-2">
          {t('cart.summary', { qty: f.qty(totals.packs, totals.loose), units: totals.units })}
        </span>
        <span className="text-right">
          <span className="block text-xs text-3">{t('cart.total')}</span>
          <Money value={totals.sum} className="font-display text-2xl font-bold" />
        </span>
      </div>
      {minOrderAmount ? (
        <div className="flex flex-col gap-1.5">
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-label={t('cart.minOrder', { amount: formatMoney(minOrderAmount) })}
            className="h-2 overflow-hidden rounded-full bg-surface-2"
          >
            <div
              className={cn(
                'h-full rounded-full motion-safe:transition-[width]',
                missing > 0 ? 'bg-warning' : 'bg-success',
              )}
              style={{ width: `${String(pct)}%` }}
            />
          </div>
          <p className={cn('text-sm font-semibold', missing > 0 ? 'text-warning' : 'text-success')}>
            {missing > 0
              ? t('cart.minLeft', { amount: formatMoney(missing) })
              : t('cart.minReached')}
          </p>
        </div>
      ) : null}
      <Button
        size="lg"
        fullWidth
        disabled={missing > 0}
        onClick={() => {
          void navigate({ to: '/checkout' });
        }}
      >
        {t('cart.checkout')}
      </Button>
      <ConfirmDialog
        title={t('cart.clearTitle')}
        description={t('cart.clearText')}
        confirmLabel={t('cart.clear')}
        cancelLabel={t('cart.cancel')}
        tone="danger"
        onConfirm={() => {
          clear();
          toast(t('cart.cleared'));
        }}
        trigger={
          <Button variant="ghost" iconLeft={<Trash2 aria-hidden className="size-4.5" />}>
            {t('cart.clear')}
          </Button>
        }
      />
    </div>
  );
}
