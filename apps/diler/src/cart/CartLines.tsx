import { useCatalogFormat } from '@barff/core';
import type { CatalogProduct } from '@barff/shared';
import { IconButton, Money, ProductArt, Stepper, cn, haptic, toast } from '@barff/ui';
import { Trash2 } from 'lucide-react';
import { useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { QuantityPad } from '../catalog/QuantityPad';
import { MAX_PACKS, useCartStore } from './store';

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
  const name = f.name(product.name);
  const price = product.packPrice ?? 0;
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
                <Money value={price} /> ·{' '}
                {t('catalog.packInfo', {
                  volume: f.volume(product.volumeMl),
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
              value={qty}
              min={0}
              max={MAX_PACKS}
              onChange={(v) => {
                haptic();
                if (v === 0) removeWithUndo(product, undoText(name));
                else setQty(product.id, v);
              }}
              onValueClick={onEdit}
              valueClickLabel={t('catalog.qtyEdit')}
              label={t('catalog.qtyLabel', { name })}
              unit={t('units.packs', { count: qty })}
              decreaseLabel={t('catalog.decrease')}
              increaseLabel={t('catalog.increase')}
            />
            <span className="text-right">
              <span className="sr-only">{t('cart.lineSum')}: </span>
              <Money value={qty * price} className="font-display font-extrabold" />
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
          value={lines[editing.id] ?? 0}
          onSubmit={(v) => {
            if (v === 0) removeWithUndo(editing, undoText(f.name(editing.name)));
            else setQty(editing.id, v);
          }}
        />
      ) : null}
    </>
  );
}
