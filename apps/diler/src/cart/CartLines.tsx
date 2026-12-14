import { useCatalogFormat } from '@barff/core';
import { lineTotalOf, splitUnits, unitPrice, type CatalogProduct } from '@barff/shared';
import { IconButton, Money, ProductArt, Stepper, cn, haptic, toast } from '@barff/ui';
import { Trash2 } from 'lucide-react';
import { useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { QuantityPad } from '../catalog/QuantityPad';
import { maxShown, shownQty, unitsFromShown, useCartStore } from './store';

/** Shuncha px chapga surilsa — o'chiriladi. */
const SWIPE_DELETE_PX = 96;
const UNDO_MS = 5000;

/** O'chirish + "Qaytarish" (Undo toast 5 s, docs/13 §4). */
function removeWithUndo(product: CatalogProduct, text: { removed: string; undo: string }) {
  const { remove, setQty } = useCartStore.getState();
  const prev = remove(product.id);
  if (prev === 0) return;
  haptic(15);
  toast(text.removed, {
    duration: UNDO_MS,
    action: {
      label: text.undo,
      onClick: () => {
        setQty(product.id, prev);
      },
    },
  });
}

function useUndoText(): (name: string) => { removed: string; undo: string } {
  const { t } = useTranslation();
  return (name) => ({ removed: t('cart.removed', { name }), undo: t('cart.undo') });
}

function CartLine({
  product,
  qty,
  onEdit,
}: {
  product: CatalogProduct;
  qty: number;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const undoText = useUndoText();
  const f = useCatalogFormat();
  const setQty = useCartStore((s) => s.setQty);
  const unit = useCartStore((s) => s.unit);
  const name = f.name(product.name);
  const size = Math.max(product.packSize, 1);
  const pieceMode = unit === 'PIECE';
  const packPrice = product.packPrice ?? 0;
  const price = pieceMode ? unitPrice(packPrice, size) : packPrice;
  const shown = shownQty(qty, size, unit);
  const { packs, loose } = splitUnits(qty, size);
  const [dx, setDx] = useState(0);
  const drag = useRef<{ x: number; y: number; id: number; active: boolean } | null>(null);

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('button')) return;
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, active: false };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d?.id !== e.pointerId) return;
    const mx = e.clientX - d.x;
    if (!d.active) {
      // Vertikal skroll — surish emas.
      if (Math.abs(e.clientY - d.y) > 10) {
        drag.current = null;
        return;
      }
      if (mx > -8) return;
      d.active = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setDx(Math.min(0, mx));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.active) return;
    if (dx <= -SWIPE_DELETE_PX) removeWithUndo(product, undoText(name));
    setDx(0);
  };

  return (
    <li className="relative overflow-hidden rounded-lg">
      <div
        aria-hidden
        className="absolute inset-0 flex items-center justify-end bg-danger pr-5 text-fg-inverse"
      >
        <Trash2 className="size-5" />
      </div>
      <div
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        style={{ transform: dx ? `translateX(${String(dx)}px)` : undefined }}
        className={cn(
          'relative flex touch-pan-y items-center gap-3 border border-border bg-surface p-2.5',
          'rounded-lg',
          dx === 0 && 'transition-transform duration-(--dur) ease-(--ease-spring)',
        )}
      >
        <ProductArt src={product.imageUrl} alt="" flavor={product.flavor} size="sm" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-heading text-sm font-bold">{name}</p>
              <p className="text-xs text-3">
                <Money value={price} suffix={false} />{' '}
                {pieceMode ? t('units.perUnit') : t('units.perPack')} ·{' '}
                {t('catalog.packInfo', {
                  volume: f.volume(product.volumeMl, product.measureUnit),
                  count: product.packSize,
                })}
              </p>
            </div>
            <IconButton
              variant="ghost"
              label={t('cart.remove', { name })}
              icon={<Trash2 aria-hidden className="size-4.5" />}
              onClick={() => {
                removeWithUndo(product, undoText(name));
              }}
              className="-mt-1 -mr-1 shrink-0 text-3 hover:text-danger"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <Stepper
              size="sm"
              value={shown}
              min={0}
              max={maxShown(size, unit)}
              onChange={(v) => {
                haptic();
                const next = unitsFromShown(v, qty, size, unit);
                if (next === 0) removeWithUndo(product, undoText(name));
                else setQty(product.id, next);
              }}
              onValueClick={onEdit}
              valueClickLabel={t('catalog.qtyEdit')}
              label={
                pieceMode ? t('catalog.qtyLabelPieces', { name }) : t('catalog.qtyLabel', { name })
              }
              unit={
                pieceMode ? t('units.pcs', { count: shown }) : t('units.packs', { count: shown })
              }
              decreaseLabel={t('catalog.decrease')}
              increaseLabel={t('catalog.increase')}
            />
            <span className="text-right">
              <span className="sr-only">{t('cart.lineSum')}: </span>
              <Money
                value={lineTotalOf(packs, loose, packPrice, size)}
                className="block font-display font-bold"
              />
              {loose > 0 && packs > 0 ? (
                <span className="block text-xs text-3">{f.qty(packs, loose)}</span>
              ) : null}
            </span>
          </div>
        </div>
      </div>
    </li>
  );
}

/** Savat qatorlari (Savat sahifasi va planshetdagi yon panel). */
export function CartLines({
  products,
  lines,
}: {
  products: readonly CatalogProduct[];
  lines: Readonly<Record<string, number>>;
}) {
  const { t } = useTranslation();
  const undoText = useUndoText();
  const f = useCatalogFormat();
  const setQty = useCartStore((s) => s.setQty);
  const unit = useCartStore((s) => s.unit);
  const [editing, setEditing] = useState<CatalogProduct | null>(null);
  const rows = products.filter((p) => (lines[p.id] ?? 0) > 0 && p.packPrice !== null);

  return (
    <>
      <p className="sr-only">{t('cart.swipeHint')}</p>
      <ul className="flex flex-col gap-2">
        {rows.map((p) => (
          <CartLine
            key={p.id}
            product={p}
            qty={lines[p.id] ?? 0}
            onEdit={() => {
              setEditing(p);
            }}
          />
        ))}
      </ul>
      {editing ? (
        <QuantityPad
          open
          onOpenChange={(o) => {
            if (!o) setEditing(null);
          }}
          name={f.name(editing.name)}
          value={shownQty(lines[editing.id] ?? 0, editing.packSize, unit)}
          unit={unit}
          packSize={editing.packSize}
          onSubmit={(v) => {
            const next = unitsFromShown(v, lines[editing.id] ?? 0, editing.packSize, unit);
            if (next === 0) removeWithUndo(editing, undoText(f.name(editing.name)));
            else setQty(editing.id, next);
          }}
        />
      ) : null}
    </>
  );
}
