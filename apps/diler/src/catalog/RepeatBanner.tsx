import { totalUnits, type FrequentProducts } from '@barff/shared';
import { Button, toast } from '@barff/ui';
import { History } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCartStore } from '../cart/store';

/** B oqim (docs/13 §2): magazinning oldingi buyurtmasini bir bosishda savatga solish. */
export function RepeatBanner({
  lastOrder,
  validIds,
  packSize,
}: {
  lastOrder: NonNullable<FrequentProducts['lastOrder']>;
  validIds: ReadonlySet<string>;
  /** Mahsulotning blokdagi dona soni (joriy katalogdan). */
  packSize: (productId: string) => number;
}) {
  const { t } = useTranslation();
  const setQty = useCartStore((s) => s.setQty);
  const items = lastOrder.items.filter((i) => validIds.has(i.productId));
  if (items.length === 0) return null;
  return (
    <div className="mb-4 flex items-center gap-3 rounded-lg border border-border bg-primary-soft p-3">
      <History aria-hidden className="size-5 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 text-sm">
        {t('catalog.repeatText', { number: lastOrder.number, count: items.length })}
      </p>
      <Button
        size="sm"
        onClick={() => {
          for (const i of items)
            setQty(i.productId, totalUnits(i.qtyPacks, i.qtyLoose, packSize(i.productId)));
          toast.success(t('catalog.repeated'));
        }}
      >
        {t('catalog.repeat')}
      </Button>
    </div>
  );
}
