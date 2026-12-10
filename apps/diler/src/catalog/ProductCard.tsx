import { useCatalogFormat } from '@barff/core';
import type { CatalogProduct } from '@barff/shared';
import { Money, ProductArt, Stepper, cn, haptic } from '@barff/ui';
import { Link } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_PACKS } from '../cart/store';
import { AvailabilityTag } from './AvailabilityTag';

export interface ProductCardProps {
  product: CatalogProduct;
  qty: number;
  /** Barqaror (useCallback) bo'lishi kerak — karta `memo`: savat o'zgarsa faqat o'sha karta chiziladi. */
  onQtyChange: (id: string, qty: number) => void;
  /** Kartani bosish — mahsulot Sheet'i (havola yangi oynada ham ochiladi). */
  onOpen?: (id: string) => void;
  /** Raqamni bosish — katta klaviatura. */
  onEdit?: (id: string) => void;
  eager?: boolean;
}

/**
 * Katalog kartasi (preview.html "Diler · Katalog"): rasm, nom, hajm/yashik, narx, `+` → Stepper.
 * `memo` — `+` bosilganda boshqa kartalar qayta chizilmaydi (INP ≤ 100 ms, docs/15 §C).
 */
export const ProductCard = memo(function ProductCard({
  product,
  qty,
  onQtyChange,
  onOpen,
  onEdit,
  eager,
}: ProductCardProps) {
  const { t } = useTranslation();
  const f = useCatalogFormat();
  const name = f.name(product.name);
  const out = product.availability === 'OUT';
  const price = product.packPrice;

  return (
    <article
      className={cn(
        // @container: tor kartada (telefon, 2 ustun) Stepper narx ostiga tushadi.
        '@container relative flex flex-col overflow-hidden rounded-lg border border-border/60 bg-surface shadow-md',
        'transition-shadow duration-(--dur) hover:shadow-lg',
        out && 'opacity-75',
      )}
    >
      <Link
        to="/product/$id"
        params={{ id: product.id }}
        onClick={(e) => {
          // Oddiy bosish — Sheet; Ctrl/⌘ yoki o'rta tugma — brauzer o'zi (yangi oyna).
          if (!onOpen || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          onOpen(product.id);
        }}
        className="group flex flex-1 flex-col focus-visible:outline-none focus-visible:[&>div:first-child]:shadow-ring"
      >
        <ProductArt src={product.imageUrl} alt="" flavor={product.flavor} eager={eager} />
        <div className="flex flex-1 flex-col px-2.5 pt-2.5">
          <h3 className="line-clamp-2 font-heading text-sm leading-snug font-bold group-hover:text-primary">
            {name}
          </h3>
          <p className="mt-0.5 text-xs text-3">
            {t('catalog.packInfo', { volume: f.volume(product.volumeMl), count: product.packSize })}
          </p>
        </div>
      </Link>

      <div className="absolute top-2 left-2 z-[2] flex gap-1">
        {product.availability !== 'IN_STOCK' ? (
          <AvailabilityTag availability={product.availability} />
        ) : null}
        {product.isMock ? (
          <span className="rounded-sm bg-surface px-1.5 py-0.5 text-xs font-bold text-3 shadow-xs">
            {t('catalog.mock')}
          </span>
        ) : null}
      </div>

      <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-2 gap-y-2 px-2.5 pt-2 pb-2.5">
        <div className="min-w-0 flex-1 leading-tight">
          {price !== null ? (
            <Money
              value={price}
              suffix={false}
              className="font-heading text-[17px] font-extrabold"
            />
          ) : null}
          <span className="block truncate text-xs text-3">{t('units.perPack')}</span>
        </div>
        {qty > 0 ? (
          <Stepper
            size="sm"
            tone="solid"
            value={qty}
            min={0}
            max={MAX_PACKS}
            onChange={(v) => {
              haptic();
              onQtyChange(product.id, v);
            }}
            {...(onEdit
              ? {
                  onValueClick: () => {
                    onEdit(product.id);
                  },
                  valueClickLabel: t('catalog.qtyEdit'),
                }
              : {})}
            label={t('catalog.qtyLabel', { name })}
            unit={t('units.packs', { count: qty })}
            decreaseLabel={t('catalog.decrease')}
            increaseLabel={t('catalog.increase')}
            className="w-full justify-between @[14rem]:w-auto"
          />
        ) : (
          <button
            type="button"
            disabled={out || price === null}
            onClick={() => {
              haptic();
              onQtyChange(product.id, 1);
            }}
            aria-label={t('catalog.add', { name })}
            className={cn(
              'relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-primary bg-grad-primary text-on-primary shadow-primary',
              'transition-transform duration-(--dur-fast) active:scale-95',
              'after:absolute after:-inset-1 after:content-[""]',
              'focus-visible:shadow-ring focus-visible:outline-none',
              'disabled:cursor-not-allowed disabled:bg-surface-3 disabled:bg-none disabled:text-3 disabled:shadow-none',
            )}
          >
            <Plus size={20} strokeWidth={2.6} aria-hidden />
          </button>
        )}
      </div>
    </article>
  );
});
