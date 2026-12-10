import { useCatalogFormat } from '@barff/core';
import { Money, cn } from '@barff/ui';
import { Link } from '@tanstack/react-router';
import { ChevronRight, ShoppingBasket } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { CartTotals } from '../cart/store';

/**
 * Suzuvchi savat paneli (preview.html `.cartbar`): jami summa, blok/dona, "Savat".
 * Sahifa oxirida `sticky` — telefonda tab bar ustida. Planshet/kompyuterda (≥ 768px) o'rniga
 * yon savat paneli (docs/13 §1).
 */
export function CartBar({ totals }: { totals: CartTotals }) {
  const { t } = useTranslation();
  const f = useCatalogFormat();
  if (totals.lines === 0) return null;
  const summary = t('cart.summary', {
    qty: f.qty(totals.packs, totals.loose),
    units: totals.units,
  });
  return (
    <div
      className={cn(
        'pointer-events-none sticky z-20 mt-4 md:hidden',
        'bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+12px)] md:bottom-6',
      )}
    >
      <Link
        to="/cart"
        aria-label={`${t('cart.open')}: ${summary}`}
        // Miqdor o'zgarsa panel "sakraydi" (docs/13 §3): key o'zgarishi animatsiyani qayta boshlaydi.
        key={`${String(totals.units)}-${String(totals.sum)}`}
        className={cn(
          'pointer-events-auto mx-auto flex h-16 max-w-xl items-center gap-3 rounded-xl py-2 pr-2 pl-3.5 animate-bump',
          'bg-grad-brand text-on-tile shadow-glow-green',
          'focus-visible:shadow-ring focus-visible:outline-none',
        )}
      >
        <span className="relative grid size-10 shrink-0 place-items-center rounded-md bg-fg-inverse/15">
          <ShoppingBasket aria-hidden className="size-5.5" />
          <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-juice-granat px-1 text-xs font-bold text-fg-inverse tabular-nums">
            {totals.lines}
          </span>
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <Money value={totals.sum} className="block font-display text-md font-bold" />
          <span className="block truncate text-xs opacity-80">{summary}</span>
        </span>
        <span className="flex h-12 items-center gap-1 rounded-lg bg-surface px-4 text-sm font-extrabold text-primary shadow-sm [text-shadow:none]">
          {t('cart.go')}
          <ChevronRight aria-hidden className="size-4.5" />
        </span>
      </Link>
    </div>
  );
}
