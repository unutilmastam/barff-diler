import { Money, cn } from '@barff/ui';
import { Link } from '@tanstack/react-router';
import { ChevronRight, ShoppingBasket } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { CartTotals } from '../cart/store';

/**
 * Suzuvchi savat paneli (preview.html `.cartbar`): jami summa, yashik/dona, "Savat".
 * Sahifa oxirida `sticky` — telefonda tab bar ustida. Planshet/kompyuterda (≥ 768px) o'rniga
 * yon savat paneli (docs/13 §1).
 */
export function CartBar({ totals }: { totals: CartTotals }) {
  const { t } = useTranslation();
  if (totals.packs === 0) return null;
  return (
    <div
      className={cn(
        'pointer-events-none sticky z-20 mt-4 md:hidden',
        'bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+12px)] md:bottom-6',
      )}
    >
      <Link
        to="/cart"
        aria-label={`${t('cart.open')}: ${t('cart.summary', { packs: totals.packs, units: totals.units })}`}
        // Miqdor o'zgarsa panel "sakraydi" (docs/13 §3): key o'zgarishi animatsiyani qayta boshlaydi.
        key={`${String(totals.packs)}-${String(totals.sum)}`}
        className={cn(
          'pointer-events-auto mx-auto flex h-16 max-w-xl items-center gap-3 rounded-xl py-2 pr-2 pl-3.5 animate-bump',
          'bg-brf-900 text-fg-inverse shadow-xl dark:bg-primary dark:text-on-primary',
          'focus-visible:shadow-ring focus-visible:outline-none',
        )}
      >
        <span className="relative grid size-10 shrink-0 place-items-center rounded-md bg-fg-inverse/15">
          <ShoppingBasket aria-hidden className="size-5.5" />
          <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-xs font-bold text-on-primary tabular-nums dark:bg-brf-950 dark:text-primary">
            {totals.lines}
          </span>
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <Money value={totals.sum} className="block font-display text-md font-extrabold" />
          <span className="block truncate text-xs opacity-80">
            {t('cart.summary', { packs: totals.packs, units: totals.units })}
          </span>
        </span>
        <span className="flex h-12 items-center gap-1 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary dark:bg-brf-950 dark:text-primary">
          {t('cart.go')}
          <ChevronRight aria-hidden className="size-4.5" />
        </span>
      </Link>
    </div>
  );
}
