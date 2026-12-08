import { useAuth, useCatalogFormat, useSession } from '@barff/core';
import { isJuiceFlavor } from '@barff/shared';
import {
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  PageBody,
  PageHeader,
  Skeleton,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cartTotals, useCart } from '../cart/store';
import { catalogQuery, categoriesQuery } from './api';
import { CartBar } from './CartBar';
import { buildChips, filterKey, matches, type CatalogFilter } from './filter';
import { ProductCard } from './ProductCard';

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

const GRID = 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 lg:gap-4';

function CatalogSkeleton() {
  return (
    <div className={GRID} aria-hidden>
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

/** Mijoz → Katalog (docs/06 §1): qidiruv, kategoriya/ta'm chiplari, karta to'ri, savat paneli. */
export function CatalogPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const session = useSession();
  const f = useCatalogFormat();
  const cart = useCart();
  const products = useQuery(catalogQuery(session));
  const categories = useQuery(categoriesQuery(session));

  const [query, setQuery] = useSessionState('barff-catalog-q', '');
  const [filter, setFilter] = useSessionState<CatalogFilter>('barff-catalog-filter', {
    kind: 'all',
  });
  const deferredQuery = useDeferredValue(query);

  const items = useMemo(() => products.data?.items ?? [], [products.data]);
  const { prune } = cart;
  useEffect(() => {
    if (products.data) prune(new Set(products.data.items.map((p) => p.id)));
  }, [products.data, prune]);

  const chips = useMemo(
    () =>
      buildChips(items, categories.data ?? [], {
        all: t('catalog.all'),
        category: (c) => (f.lang === 'ru' ? c.name.ru : c.name.uz),
        flavor: f.flavor,
      }),
    [items, categories.data, f, t],
  );
  // Tanlangan chip endi yo'q bo'lsa (mahsulot o'chirilgan) — "Hammasi".
  const activeKey = chips.some((c) => c.key === filterKey(filter)) ? filterKey(filter) : 'all';

  const visible = useMemo(() => {
    const active: CatalogFilter = activeKey === 'all' ? { kind: 'all' } : filter;
    return items.filter((p) => matches(p, active, deferredQuery, f.flavor));
  }, [items, activeKey, filter, deferredQuery, f]);
  const totals = cartTotals(cart.lines, items);
  const firstName = user?.fullName.split(' ')[0] ?? '';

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
        <div className={GRID}>
          {visible.map((p, i) => (
            <ProductCard
              key={p.id}
              product={p}
              eager={i < 4}
              qty={cart.lines[p.id] ?? 0}
              onQtyChange={(qty) => {
                cart.setQty(p.id, qty);
              }}
            />
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={user ? t('common.greeting', { name: firstName }) : t('nav.catalog')}
        subtitle={user?.dealer?.companyName ?? t('nav.catalog')}
      />
      <PageBody className="pb-6">
        <h2 className="sr-only">{t('nav.catalog')}</h2>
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
          containerClassName="mb-3"
        />

        {chips.length > 1 ? (
          <div
            role="group"
            aria-label={t('catalog.filters')}
            className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0 [&::-webkit-scrollbar]:hidden"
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

        {body}
        <CartBar totals={totals} />
      </PageBody>
    </>
  );
}
