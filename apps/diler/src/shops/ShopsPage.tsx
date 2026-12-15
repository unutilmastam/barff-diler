import { useOfflinePrefill, useSession } from '@barff/core';
import { SHOP_SORTS, type Shop, type ShopSort } from '@barff/shared';
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  MapView,
  PageBody,
  PageHeader,
  SegmentedControl,
  Select,
  SkeletonGroup,
  Skeleton,
  type MapMarkerData,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { List, Map as MapIcon, Plus, Search, UsersRound, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { agentHomeQuery } from '../orders/api';
import { DEFAULT_CENTER, MAPS_KEY, SHOPS_CACHE_KEY, shopsQuery, type ShopFilters } from './api';
import { useMapLabels } from './mapLabels';
import { ShopFormSheet } from './ShopFormSheet';
import { DebtBadge, ShopAvatar, ShopRow } from './ShopRow';
import { useHere } from './useHere';

type View = 'list' | 'map';

const DEFAULT_FILTERS: ShopFilters = {
  q: '',
  mine: false,
  debt: false,
  stale: false,
  sort: 'near',
};

function useDebounced<T>(value: T, ms: number): T {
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

function useSessionState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(key);
      return raw ? { ...initial, ...(JSON.parse(raw) as Partial<T>) } : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      // private rejim
    }
  }, [key, value]);
  return [value, setValue] as const;
}

function ListSkeleton() {
  return (
    <SkeletonGroup>
      {Array.from({ length: 6 }, (_, i) => (
        <div
          key={i}
          className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3"
        >
          <Skeleton className="size-12 rounded-md" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        </div>
      ))}
    </SkeletonGroup>
  );
}

function markerTone(s: Shop): MapMarkerData['tone'] {
  if (s.debt > 0) return 'danger';
  return s.isMine ? 'primary' : 'muted';
}

/** Xarita rejimida marker bosilganda pastdan chiqadigan karta (docs/13 §6). */
function SelectedShopCard({ shop, onClose }: { shop: Shop; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="absolute inset-x-3 bottom-3 z-20 flex items-center gap-3 rounded-lg border border-border bg-bg-elevated p-3 shadow-xl motion-safe:animate-rise">
      <ShopAvatar shop={shop} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{shop.name}</p>
        <p className="truncate text-sm text-2">{shop.addressText}</p>
        <DebtBadge debt={shop.debt} className="mt-1" />
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <button
          type="button"
          aria-label={t('common.close')}
          onClick={onClose}
          className="flex size-11 items-center justify-center rounded-full text-2 hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
        >
          <X aria-hidden className="size-5" />
        </button>
        <Link
          to="/shops/$id"
          params={{ id: shop.id }}
          className="min-h-11 rounded-md px-3 py-2.5 text-sm font-semibold text-primary hover:bg-primary-soft focus-visible:shadow-ring focus-visible:outline-none"
        >
          {t('shops.open')}
        </Link>
      </div>
    </div>
  );
}

/**
 * Diler → Magazinlar (docs/13 §6): ro'yxat ⇄ xarita, qidiruv (nom/egasi/telefon), filtrlar
 * (mening, qarzi bor, uzoq vaqt buyurtmasiz), tartib (yaqinlik/nom/oxirgi buyurtma).
 * Barcha dilerlar barcha magazinlarni ko'radi; "Mening" — filtr.
 */
export function ShopsPage() {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const labels = useMapLabels();
  const [view, setView] = useSessionState<{ v: View }>('barff-shops-view', { v: 'list' });
  const [filters, setFilters] = useSessionState<ShopFilters>('barff-shops-filter', DEFAULT_FILTERS);
  const q = useDebounced(filters.q, 300);
  const effective = useMemo(() => ({ ...filters, q }), [filters, q]);
  const gps = useHere();
  const here = gps.status === 'ok' ? gps.here : null;
  const shops = useQuery(shopsQuery(session, effective, here));
  useOfflinePrefill(shopsQuery(session, DEFAULT_FILTERS, null).queryKey, SHOPS_CACHE_KEY);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const items = useMemo(() => shops.data?.items ?? [], [shops.data]);
  const filtered = Boolean(effective.q.trim()) || filters.mine || filters.debt || filters.stale;
  const markers = useMemo<MapMarkerData[]>(
    () =>
      items.flatMap((s) =>
        s.lat === null || s.lng === null
          ? []
          : [{ id: s.id, lat: s.lat, lng: s.lng, label: s.name, tone: markerTone(s) }],
      ),
    [items],
  );
  const selectedShop = items.find((s) => s.id === selected) ?? null;

  const set = (patch: Partial<ShopFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
  };
  const reset = () => {
    setFilters(DEFAULT_FILTERS);
  };

  const sortLabel: Record<ShopSort, string> = {
    near: t('shops.sortNear'),
    name: t('shops.sortName'),
    lastOrder: t('shops.sortLastOrder'),
  };

  let body;
  if (shops.isPending) {
    body = view.v === 'map' ? <Skeleton className="h-[60dvh] rounded-lg" /> : <ListSkeleton />;
  } else if (shops.isError) {
    body = (
      <ErrorState
        title={t('shops.loadError')}
        description={t('common.networkError')}
        retryLabel={t('common.retry')}
        retrying={shops.isFetching}
        onRetry={() => void shops.refetch()}
      />
    );
  } else if (items.length === 0) {
    body = filtered ? (
      <EmptyState
        icon={<Search aria-hidden strokeWidth={1.75} />}
        title={t('shops.emptyFilteredTitle')}
        description={t('shops.emptyFilteredText')}
        action={
          <Button variant="ghost" onClick={reset}>
            {t('shops.resetFilters')}
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={<Icon.DealerShop aria-hidden />}
        title={t('shops.emptyTitle')}
        description={t('shops.emptyText')}
        action={
          <Button
            iconLeft={<Plus aria-hidden />}
            onClick={() => {
              setCreating(true);
            }}
          >
            {t('shops.new')}
          </Button>
        }
      />
    );
  } else if (view.v === 'map') {
    body = (
      <MapView
        apiKey={MAPS_KEY}
        center={here ?? DEFAULT_CENTER}
        zoom={13}
        markers={markers}
        cluster
        fitMarkers={!here}
        me={here}
        selectedId={selected}
        onMarkerClick={setSelected}
        labels={labels.map}
        className="h-[calc(100dvh-var(--sp-16)*4.5)] min-h-80"
      >
        {selectedShop ? (
          <SelectedShopCard
            shop={selectedShop}
            onClose={() => {
              setSelected(null);
            }}
          />
        ) : null}
      </MapView>
    );
  } else {
    body = (
      <>
        <p className="sr-only" aria-live="polite">
          {t('shops.results', { count: shops.data.total })}
        </p>
        <ul className="flex flex-col gap-2">
          {items.map((s) => (
            <li key={s.id}>
              <ShopRow shop={s} />
            </li>
          ))}
        </ul>
        {shops.data.total > items.length ? (
          <p className="mt-3 text-center text-sm text-3">
            {t('shops.more', { count: shops.data.total - items.length })}
          </p>
        ) : null}
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={t('nav.clients')}
        actions={
          <Button
            size="sm"
            iconLeft={<Plus aria-hidden />}
            onClick={() => {
              setCreating(true);
            }}
          >
            {t('shops.new')}
          </Button>
        }
      />
      <PageBody className="flex flex-col gap-3">
        <NewClientsCard />
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <Input
            type="search"
            aria-label={t('shops.searchLabel')}
            placeholder={t('shops.search')}
            iconLeft={<Search aria-hidden />}
            value={filters.q}
            enterKeyHint="search"
            autoComplete="off"
            containerClassName="md:flex-1"
            onChange={(e) => {
              set({ q: e.target.value });
            }}
          />
          <SegmentedControl
            aria-label={t('shops.viewLabel')}
            items={[
              { value: 'list', label: t('shops.viewList'), icon: <List aria-hidden /> },
              { value: 'map', label: t('shops.viewMap'), icon: <MapIcon aria-hidden /> },
            ]}
            value={view.v}
            onValueChange={(v) => {
              setView({ v: v === 'map' ? 'map' : 'list' });
            }}
          />
        </div>
        <div
          className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0"
          role="group"
          aria-label={t('shops.filters')}
        >
          <Chip
            selected={filters.mine}
            onSelectedChange={(v) => {
              set({ mine: v });
            }}
          >
            {t('shops.filterMine')}
          </Chip>
          <Chip
            selected={filters.debt}
            onSelectedChange={(v) => {
              set({ debt: v });
            }}
          >
            {t('shops.filterDebt')}
          </Chip>
          <Chip
            selected={filters.stale}
            onSelectedChange={(v) => {
              set({ stale: v });
            }}
          >
            {t('shops.filterStale')}
          </Chip>
          <Select
            className="ml-auto w-44 shrink-0"
            value={filters.sort}
            options={SHOP_SORTS.map((s) => ({ value: s, label: sortLabel[s] }))}
            onValueChange={(v) => {
              const sort = SHOP_SORTS.find((s) => s === v);
              if (sort) set({ sort });
            }}
          />
        </div>
        {filters.sort === 'near' && gps.status === 'unavailable' ? (
          <p className="text-xs text-3">{t('shops.gpsOff')}</p>
        ) : null}
        {body}
      </PageBody>
      <ShopFormSheet
        open={creating}
        onOpenChange={setCreating}
        mode={{ kind: 'create' }}
        onSaved={(shop) => {
          void navigate({ to: '/shops/$id', params: { id: shop.id } });
        }}
        onPickExisting={(id) => {
          void navigate({ to: '/shops/$id', params: { id } });
        }}
      />
    </>
  );
}

/** B57: bosh sahifadagi "Yangi mijozlar" ko'rsatkichi endi shu yerda (bosh sahifada — Qarzlar). */
function NewClientsCard() {
  const { t } = useTranslation();
  const session = useSession();
  const home = useQuery(agentHomeQuery(session, null));
  if (!home.data) return null;
  const today = home.data.today.newShops;
  const week = home.data.days.reduce((sum, d) => sum + d.newShops, 0);
  return (
    <div
      data-new-clients
      className="flex items-center gap-3 rounded-xl border border-border/70 bg-tile-orange p-3 shadow-sm"
    >
      <span
        aria-hidden
        className="grid size-11 shrink-0 place-items-center rounded-full bg-grad-orange text-on-primary shadow-md [&_svg]:size-5"
      >
        <UsersRound />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-2">{t('home.tileClients')}</p>
        <p className="font-heading text-[17px] font-extrabold text-1">
          {t('debts.newClientsToday', { count: today })}
        </p>
      </div>
      {week > 0 ? (
        <p className="shrink-0 text-right text-xs text-2">{t('shops.newWeek', { count: week })}</p>
      ) : null}
    </div>
  );
}
