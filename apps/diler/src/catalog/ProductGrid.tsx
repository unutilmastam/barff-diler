import type { CatalogProduct } from '@barff/shared';
import { useMediaQuery } from '@barff/ui';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** docs/13 §3: 50+ mahsulotda virtualizatsiya (TanStack Virtual). */
export const VIRTUALIZE_FROM = 50;

export const GRID_CLASS =
  'grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 lg:gap-4';

/** GRID_CLASS bilan bir xil ustunlar soni (planshetda yon savat bo'lsa ham — viewport bo'yicha). */
function useColumns(): number {
  const sm = useMediaQuery('(min-width: 640px)');
  const lg = useMediaQuery('(min-width: 1024px)');
  return lg ? 4 : sm ? 3 : 2;
}

function VirtualGrid({
  items,
  render,
}: {
  items: readonly CatalogProduct[];
  render: (p: CatalogProduct, index: number) => ReactNode;
}) {
  const cols = useColumns();
  const rows = Math.ceil(items.length / cols);
  const ref = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  useLayoutEffect(() => {
    setOffset(ref.current ? ref.current.getBoundingClientRect().top + window.scrollY : 0);
  }, []);
  const v = useWindowVirtualizer({
    count: rows,
    estimateSize: () => 260,
    overscan: 3,
    scrollMargin: offset,
  });

  return (
    <div ref={ref} style={{ height: v.getTotalSize(), position: 'relative' }}>
      {v.getVirtualItems().map((row) => (
        <div
          key={row.key}
          data-index={row.index}
          ref={v.measureElement}
          className={`${GRID_CLASS} absolute inset-x-0 top-0 pb-2.5 sm:pb-3 lg:pb-4`}
          style={{ transform: `translateY(${String(row.start - v.options.scrollMargin)}px)` }}
        >
          {items
            .slice(row.index * cols, row.index * cols + cols)
            .map((p, i) => render(p, row.index * cols + i))}
        </div>
      ))}
    </div>
  );
}

/** Mahsulot to'ri: oz bo'lsa oddiy grid, 50+ bo'lsa faqat ko'rinadigan qatorlar chiziladi. */
export function ProductGrid({
  items,
  render,
}: {
  items: readonly CatalogProduct[];
  render: (p: CatalogProduct, index: number) => ReactNode;
}) {
  if (items.length >= VIRTUALIZE_FROM) return <VirtualGrid items={items} render={render} />;
  return <div className={GRID_CLASS}>{items.map((p, i) => render(p, i))}</div>;
}
