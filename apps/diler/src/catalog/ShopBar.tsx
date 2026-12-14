import { cn } from '@barff/ui';
import { ChevronRight, Store } from 'lucide-react';
import { startTransition, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCart } from '../cart/store';
import { ShopPickerSheet } from '../orders/ShopPickerSheet';
import { useSelectedShop } from '../orders/useSelectedShop';
import { useHere } from '../shops/useHere';

/**
 * B41: "Yangi buyurtma" (o'rtadagi "+") katalogni ochadi — tepada qaysi magazin uchun
 * buyurtma olinayotgani; tanlanmagan bo'lsa "Magazin tanlang" (docs/13 §2 "Magazindan boshlash").
 */
export function ShopBar() {
  const { t } = useTranslation();
  const cart = useCart();
  const here = useHere();
  const { shop, loading } = useSelectedShop(cart.shopId);
  const [open, setOpen] = useState(false);
  const empty = !cart.shopId;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          // INP (docs/15 §C): bosish darhol javob beradi, oyna — keyingi kadrda.
          startTransition(() => {
            setOpen(true);
          });
        }}
        className={cn(
          'mb-3 flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left shadow-sm transition-colors duration-(--dur) focus-visible:shadow-ring focus-visible:outline-none',
          empty
            ? 'border-primary/40 border-dashed bg-primary-soft text-primary hover:bg-primary-soft'
            : 'border-border/70 bg-surface hover:bg-surface-2',
        )}
      >
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-lg bg-grad-primary text-on-primary [&_svg]:size-5"
        >
          <Store />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] text-2">{t('catalog.shopFor')}</span>
          <span className="block truncate font-semibold text-1">
            {empty ? t('catalog.pickShop') : loading ? '…' : (shop?.name ?? t('catalog.pickShop'))}
          </span>
        </span>
        <span className="shrink-0 text-sm font-semibold text-link">
          {empty ? '' : t('catalog.changeShop')}
        </span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-3" />
      </button>
      <ShopPickerSheet
        open={open}
        onOpenChange={setOpen}
        here={here}
        onPick={(s) => {
          cart.setShop(s.id);
          setOpen(false);
        }}
      />
    </>
  );
}
