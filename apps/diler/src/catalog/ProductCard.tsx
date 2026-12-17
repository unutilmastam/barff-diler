import { useCatalogFormat } from '@barff/core';
import { unitPrice, type CatalogProduct } from '@barff/shared';
import { Money, ProductArt, Stepper, cn, haptic } from '@barff/ui';
import { Link } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { maxShown, shownQty, unitsFromShown, type QtyUnit } from '../cart/store';
import { AvailabilityTag } from './AvailabilityTag';

export interface ProductCardProps {
  product: CatalogProduct;
  /** Savatdagi miqdor — DONADA. */
  qty: number;
  /** Hisob birligi (DONA | BLOK) — narx va Stepper shu birlikda. */
  unit: QtyUnit;
  /** Yangi miqdor DONADA. Barqaror (useCallback) bo'lishi kerak — karta `memo`: savat o'zgarsa faqat o'sha karta chiziladi. */
  onQtyChange: (id: string, qty: number) => void;
  /** Kartani bosish — mahsulot Sheet'i (havola yangi oynada ham ochiladi). */
  onOpen?: (id: string) => void;
  /** Raqamni bosish — katta klaviatura. */
  onEdit?: (id: string) => void;
  eager?: boolean;
  /** B82: mahsulot chegirmasi foizi (chegirma yoqilgan bo'lsa). */
  discountPct?: number | undefined;
}

/**
 * Katalog kartasi (preview.html "Diler · Katalog"): rasm, nom, hajm/blok, narx, `+` → Stepper.
 * `memo` — `+` bosilganda boshqa kartalar qayta chizilmaydi (INP ≤ 100 ms, docs/15 §C).
 */
export const ProductCard = memo(function ProductCard({
  product,
  qty,
  unit,
  onQtyChange,
  onOpen,
  onEdit,
  eager,
  discountPct,
}: ProductCardProps) {
  const { t } = useTranslation();
  const f = useCatalogFormat();
  const name = f.name(product.name);
  const out = product.availability === 'OUT';
  const pieceMode = unit === 'PIECE';
  const size = Math.max(product.packSize, 1);
  const price =
    product.packPrice === null
      ? null
      : pieceMode
        ? unitPrice(product.packPrice, size)
        : product.packPrice;
  const shown = shownQty(qty, size, unit);
  // BLOK rejimida bloklarga to'lmagan dona ham bo'lsa — aniq miqdor alohida ko'rsatiladi.
  const mixed = !pieceMode && qty > 0 && qty % size !== 0;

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
        <ProductArt src={product.imageUrl} alt="" flavor={product.flavor} eager={eager}>
          {/* B82: chegirma foizi — pastki chap burchakda, faqat chegirma yoqilgan bo'lsa. */}
          {discountPct ? (
            <span
              data-testid="discount-badge"
              className="absolute bottom-1.5 left-1.5 z-[2] rounded-full bg-danger px-2 py-0.5 font-display text-[11px] leading-4 font-extrabold text-on-primary tabular-nums shadow-sm"
            >
              {discountPct}%
            </span>
          ) : null}
          {/* B79: hajm belgisi — pastki o'ngda; qorong'i rejimda ham oq fon (B82). */}
          <span
            data-testid="volume-badge"
            className="absolute right-1.5 bottom-1.5 z-[2] rounded-full bg-surface/90 px-2 py-0.5 font-display text-[11px] leading-4 font-extrabold tracking-wide text-primary uppercase shadow-sm ring-1 ring-primary/15 backdrop-blur-sm dark:bg-brf-50 dark:text-brf-500 dark:ring-0"
          >
            {f.volume(product.volumeMl, product.measureUnit)}
          </span>
        </ProductArt>
        <div className="flex flex-1 flex-col px-2.5 pt-2.5">
          <h3 className="line-clamp-2 font-heading text-sm leading-snug font-bold group-hover:text-primary">
            {name}
          </h3>
          <p className="mt-0.5 text-xs text-3">
            {t('catalog.packInfo', {
              volume: f.volume(product.volumeMl, product.measureUnit),
              count: product.packSize,
            })}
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
          <span className="block truncate text-xs text-3">
            {pieceMode ? t('units.perUnit') : t('units.perPack')}
          </span>
          {mixed ? (
            <span className="block truncate text-xs font-semibold text-primary">
              {t('catalog.inCartQty', { qty: f.units(qty, size) })}
            </span>
          ) : null}
        </div>
        {shown > 0 ? (
          <Stepper
            size="sm"
            tone="solid"
            value={shown}
            min={0}
            max={maxShown(size, unit)}
            onChange={(v) => {
              haptic();
              onQtyChange(product.id, unitsFromShown(v, qty, size, unit));
            }}
            {...(onEdit
              ? {
                  onValueClick: () => {
                    onEdit(product.id);
                  },
                  valueClickLabel: t('catalog.qtyEdit'),
                }
              : {})}
            label={
              pieceMode ? t('catalog.qtyLabelPieces', { name }) : t('catalog.qtyLabel', { name })
            }
            unit={pieceMode ? t('units.pcs', { count: shown }) : t('units.packs', { count: shown })}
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
              onQtyChange(product.id, unitsFromShown(shown + 1, qty, size, unit));
            }}
            aria-label={t('catalog.add', { name })}
            className={cn(
              'relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-primary text-on-primary shadow-primary',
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
