import { useCatalogFormat, useOfflinePrefill, useSession } from '@barff/core';
import { isJuiceFlavor } from '@barff/shared';
import {
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  PageBody,
  PageHeader,
  Sheet,
  Skeleton,
  useMediaQuery,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChartNoAxesColumn, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CartLines } from '../cart/CartLines';
import { CartSummary } from '../cart/CartSummary';
import { cartTotals, shownQty, unitsFromShown, useCart } from '../cart/store';
import { catalogCacheKey, catalogQuery, categoriesQuery } from './api';
import { CartBar } from './CartBar';
import { agentConfigQuery, frequentQuery, serverShopId } from '../orders/api';
import { buildChips, filterKey, matches, type CatalogFilter, type FilterChip } from './filter';
import { RepeatBanner } from './RepeatBanner';
import { ShopBar } from './ShopBar';
import { ProductCard } from './ProductCard';
import { GRID_CLASS, ProductGrid } from './ProductGrid';
import { ProductDetails } from './ProductPage';
import { QuantityPad } from './QuantityPad';
import { UnitToggle } from './UnitToggle';

const MQ_TABLET = '(min-width: 768px)';

/** Qidiruv: debounce 150 ms (docs/13 §3) — har harfda butun to'r qayta chizilmaydi. */
function useDebounced<T>(value: T, ms = 150): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => {
      setV(value);
    }, ms);
    return () => {
      window.clearTimeout(id);
    };
  }, [value, ms]);
  return v;
}

/** Sahifadan chiqib qaytganda filtr va qidiruv saqlanadi (sessiya davomida). */
function useSessionState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      // private rejim — saqlanmaydi, xato emas
    }
  }, [key, value]);
  return [value, setValue] as const;
}

function CatalogSkeleton() {
  return (
    <div className={GRID_CLASS} aria-hidden>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-lg border border-border bg-surface">
          <Skeleton className="h-32 rounded-none" />
          <div className="flex flex-col gap-2 p-2.5">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-3/5" />
            <div className="mt-1 flex items-center justify-between">
              <Skeleton className="h-5 w-16" />
              <Skeleton className="size-9" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Diler → Katalog (docs/13 §3): qidiruv (150 ms), kategoriya/ta'm chiplari, karta to'ri
 * (50+ da virtual), mahsulot Sheet'i, raqam klaviaturasi, savat paneli; planshetda 2 ustun.
 */
export function CatalogPage() {
  const { t } = useTranslation();
  const session = useSession();
  const f = useCatalogFormat();
  const cart = useCart();
  const priceShop = serverShopId(cart.shopId);
  const products = useQuery(catalogQuery(session, priceShop));
  useOfflinePrefill(catalogQuery(session, priceShop).queryKey, catalogCacheKey(priceShop));
  const frequent = useQuery(frequentQuery(session, priceShop));
  const frequentIds = frequent.data?.productIds;
  useOfflinePrefill(categoriesQuery(session).queryKey, 'catalog:categories');
  const categories = useQuery(categoriesQuery(session));
  // B82: kartadagi chegirma belgisi — admin chegirmani yoqqan bo'lsa.
  const discount = useQuery(agentConfigQuery(session)).data?.discount;
  const discountPcts = useMemo(
    () => new Map(discount?.enabled ? discount.products.map((d) => [d.productId, d.pct]) : []),
    [discount],
  );

  const [query, setQuery] = useSessionState('barff-catalog-q', '');
  const [filter, setFilter] = useSessionState<CatalogFilter>('barff-catalog-filter', {
    kind: 'all',
  });
  const deferredQuery = useDebounced(query);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const wide = useMediaQuery(MQ_TABLET);

  const items = useMemo(() => products.data?.items ?? [], [products.data]);
  const { prune } = cart;
  useEffect(() => {
    if (products.data) prune(products.data.items);
  }, [products.data, prune]);

  const chips = useMemo(() => {
    const base = buildChips(items, categories.data ?? [], {
      all: t('catalog.all'),
      category: (c) => (f.lang === 'ru' ? c.name.ru : c.name.uz),
      flavor: f.flavor,
    });
    if (!frequentIds?.length) return base;
    const [all, ...rest] = base;
    return [
      ...(all ? [all] : []),
      {
        key: 'frequent',
        filter: { kind: 'frequent' },
        label: t('catalog.frequent'),
      } satisfies FilterChip,
      ...rest,
    ];
  }, [items, categories.data, f, t, frequentIds]);
  // Tanlangan chip endi yo'q bo'lsa (mahsulot o'chirilgan) — "Hammasi".
  const activeKey = chips.some((c) => c.key === filterKey(filter)) ? filterKey(filter) : 'all';

  const visible = useMemo(() => {
    const active: CatalogFilter = activeKey === 'all' ? { kind: 'all' } : filter;
    if (active.kind === 'frequent' && frequentIds) {
      const rank = new Map(frequentIds.map((id, i) => [id, i]));
      return items
        .filter((p) => rank.has(p.id) && matches(p, { kind: 'all' }, deferredQuery, f.flavor))
        .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
    }
    return items.filter((p) => matches(p, active, deferredQuery, f.flavor));
  }, [items, activeKey, filter, deferredQuery, f, frequentIds]);
  const totals = cartTotals(cart.lines, items);

  const resetFilters = () => {
    setQuery('');
    setFilter({ kind: 'all' });
  };

  let body;
  if (products.isPending) {
    body = <CatalogSkeleton />;
  } else if (products.isError) {
    body = (
      <ErrorState
        title={t('catalog.loadError')}
        description={t('common.networkError')}
        retryLabel={t('common.retry')}
        retrying={products.isFetching}
        onRetry={() => void products.refetch()}
      />
    );
  } else if (items.length === 0) {
    body = (
      <EmptyState
        icon={<Icon.JuiceCrate aria-hidden />}
        title={t('catalog.emptyCatalogTitle')}
        description={t('catalog.emptyCatalogText')}
      />
    );
  } else if (visible.length === 0) {
    body = (
      <EmptyState
        icon={<Search aria-hidden strokeWidth={1.75} />}
        title={t('catalog.emptyTitle')}
        description={t('catalog.emptyText')}
        action={
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-11 rounded-md px-4 font-semibold text-primary hover:bg-primary-soft focus-visible:shadow-ring focus-visible:outline-none"
          >
            {t('catalog.resetFilters')}
          </button>
        }
      />
    );
  } else {
    body = (
      <>
        <p className="sr-only" aria-live="polite">
          {t('catalog.results', { count: visible.length })}
        </p>
        <ProductGrid
          items={visible}
          render={(p, i) => (
            <ProductCard
              key={p.id}
              product={p}
              eager={i < 4}
              qty={cart.lines[p.id] ?? 0}
              unit={cart.unit}
              onQtyChange={cart.setQty}
              onOpen={setOpenId}
              onEdit={setEditId}
              discountPct={discountPcts.get(p.id)}
            />
          )}
        />
      </>
    );
  }

  const openProduct = openId ? items.find((p) => p.id === openId) : undefined;
  const editProduct = editId ? items.find((p) => p.id === editId) : undefined;

  return (
    <>
      <PageHeader title={t('nav.catalog')} actions={<UnitToggle />} />
      <PageBody className="pb-6 md:grid md:grid-cols-[minmax(0,1fr)_20rem] md:items-start md:gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0">
          <h2 className="sr-only">{t('nav.catalog')}</h2>
          <ShopBar />
          {/* B80: qisqa qidiruv + yonida "Analitika". */}
          <div className="mb-3 flex items-center gap-2">
            <Input
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              aria-label={t('catalog.searchLabel')}
              placeholder={t('catalog.search')}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
              iconLeft={<Search aria-hidden className="size-5" />}
              iconRight={
                query ? (
                  <button
                    type="button"
                    aria-label={t('common.close')}
                    onClick={() => {
                      setQuery('');
                    }}
                    className="relative grid size-8 place-items-center rounded-full text-3 hover:bg-surface-2 hover:text-1 after:absolute after:-inset-1.5 after:content-['']"
                  >
                    <X aria-hidden className="size-4.5" />
                  </button>
                ) : undefined
              }
              containerClassName="min-w-0 flex-1"
            />
            <Link
              to="/stats"
              data-testid="analytics-link"
              className="flex h-12 shrink-0 items-center gap-2 rounded-lg bg-linear-to-br from-primary to-info pr-3.5 pl-2 font-semibold text-on-primary shadow-sm transition-transform hover:brightness-105 focus-visible:shadow-ring focus-visible:outline-none active:scale-[0.97] motion-reduce:transition-none"
            >
              <span className="grid size-8 place-items-center rounded-md bg-on-primary/20">
                <ChartNoAxesColumn aria-hidden className="size-5" strokeWidth={2.25} />
              </span>
              <span className="text-sm">{t('analytics.open')}</span>
            </Link>
          </div>

          {chips.length > 1 ? (
            <div
              role="group"
              aria-label={t('catalog.filters')}
              className="mb-4 flex gap-2 overflow-x-auto overscroll-x-contain scroll-px-1 rounded-md px-0.5 py-1 [scrollbar-width:none] md:flex-wrap [&::-webkit-scrollbar]:hidden"
            >
              {chips.map((c) => (
                <Chip
                  key={c.key}
                  selected={c.key === activeKey}
                  {...(c.flavor && isJuiceFlavor(c.flavor) ? { dot: c.flavor } : {})}
                  onClick={() => {
                    setFilter(c.filter);
                  }}
                >
                  {c.label}
                </Chip>
              ))}
            </div>
          ) : null}

          {frequent.data?.lastOrder && totals.lines === 0 ? (
            <RepeatBanner
              lastOrder={frequent.data.lastOrder}
              validIds={new Set(items.map((p) => p.id))}
              packSize={(id) => items.find((p) => p.id === id)?.packSize ?? 1}
            />
          ) : null}
          {body}
          <CartBar totals={totals} />
        </div>

        {/* Planshet/kompyuter (≥ 768px): o'ngda doim ochiq savat (docs/13 §1). Telefonda chizilmaydi. */}
        {wide ? (
          <aside
            aria-label={t('cart.title')}
            className="sticky top-4 flex max-h-[calc(100dvh-2rem)] flex-col gap-3 overflow-hidden rounded-lg border border-border bg-surface p-4 shadow-sm"
          >
            <h2 className="font-heading text-lg font-bold">{t('cart.title')}</h2>
            {totals.lines === 0 ? (
              <p className="py-6 text-center text-sm text-3">{t('cart.emptyText')}</p>
            ) : (
              <>
                <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
                  <CartLines products={items} lines={cart.lines} />
                </div>
                <CartSummary
                  totals={totals}
                  minOrderAmount={products.data?.minOrderAmount ?? null}
                />
              </>
            )}
          </aside>
        ) : null}
      </PageBody>

      {openProduct ? (
        <Sheet
          open
          onOpenChange={(o) => {
            if (!o) setOpenId(null);
          }}
          title={f.name(openProduct.name)}
          side="auto"
        >
          <ProductDetails
            product={openProduct}
            onDone={() => {
              setOpenId(null);
            }}
          />
        </Sheet>
      ) : null}
      {editProduct ? (
        <QuantityPad
          open
          onOpenChange={(o) => {
            if (!o) setEditId(null);
          }}
          name={f.name(editProduct.name)}
          value={shownQty(cart.lines[editProduct.id] ?? 0, editProduct.packSize, cart.unit)}
          unit={cart.unit}
          packSize={editProduct.packSize}
          onSubmit={(v) => {
            cart.setQty(
              editProduct.id,
              unitsFromShown(v, cart.lines[editProduct.id] ?? 0, editProduct.packSize, cart.unit),
            );
          }}
        />
      ) : null}
    </>
  );
}
