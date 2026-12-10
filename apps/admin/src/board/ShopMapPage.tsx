import { useSession } from '@barff/core';
import {
  MAP_ACTIVITY_FILTERS,
  MAP_DEBT_FILTERS,
  MAP_SHOP_TONES,
  filterMapShops,
  type MapFilter,
  type MapShop,
  type MapShopTone,
} from '@barff/shared';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Input,
  MapView,
  Money,
  NavigateButton,
  PageBody,
  PageHeader,
  Select,
  Sheet,
  buttonClass,
  cn,
  type MapHeatPoint,
  type MapMarkerData,
  type MapVehicle,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  Flame,
  MapPinOff,
  Phone,
  SlidersHorizontal,
  ShoppingCart,
  Store,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ExportButtons, QueryState } from '../finance/common';
import { fmtDate } from '../finance/format';
import { liveQuery } from '../tracking/api';
import { mapExportPath, mapOrdersQuery, shopMapQuery } from './api';
import { DEFAULT_CENTER, MAPS_KEY, SHOP_TONE, SHOP_TONE_DOT, useMapLabels } from './format';

const LAYERS = ['shops', 'orders', 'couriers', 'factory', 'heat'] as const;
type Layer = (typeof LAYERS)[number];
const LAYER_ICON = {
  shops: <Store aria-hidden />,
  orders: <ShoppingCart aria-hidden />,
  couriers: <Truck aria-hidden />,
  factory: <Warehouse aria-hidden />,
  heat: <Flame aria-hidden />,
} satisfies Record<Layer, ReactNode>;

type Filter = Required<Pick<MapFilter, 'debt' | 'activity'>> & {
  q: string;
  region: string;
  district: string;
  tone: MapShopTone | '';
  priceListId: string;
  agentId: string;
  minVolume: string;
};

const EMPTY: Filter = {
  q: '',
  region: '',
  district: '',
  tone: '',
  priceListId: '',
  agentId: '',
  debt: 'any',
  activity: 'any',
  minVolume: '',
};

function toMapFilter(f: Filter): MapFilter {
  return {
    ...(f.q.trim() ? { q: f.q.trim() } : {}),
    ...(f.region ? { region: f.region } : {}),
    ...(f.district ? { district: f.district } : {}),
    ...(f.tone ? { tone: f.tone } : {}),
    ...(f.priceListId ? { priceListId: Number(f.priceListId) } : {}),
    ...(f.agentId ? { agentId: f.agentId } : {}),
    ...(f.minVolume && Number(f.minVolume) > 0 ? { minVolume: Number(f.minVolume) } : {}),
    debt: f.debt,
    activity: f.activity,
  };
}

/** Radix Select bo'sh qiymatni qabul qilmaydi — "hammasi" belgisi. */
const ALL = '_all';
const fromAll = (v: string) => (v === ALL ? '' : v);

const uniq = (pairs: readonly (readonly [string, string])[]) =>
  [...new Map(pairs).entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));

/** Magazinlar xaritasi (docs/10 §B): holat ranglari, aylanma o'lchami, qatlamlar, filtrlar. */
export function ShopMapPage() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery(shopMapQuery(session));
  const [layers, setLayers] = useState<ReadonlySet<Layer>>(() => new Set(['shops', 'factory']));
  const [filter, setFilter] = useState<Filter>(EMPTY);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [noLocOpen, setNoLocOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const orders = useQuery(mapOrdersQuery(session, layers.has('orders')));
  const live = useQuery({ ...liveQuery(session), enabled: layers.has('couriers') });
  const labels = useMapLabels();

  const all = q.data?.items;
  const shown = useMemo(() => (all ? filterMapShops(all, toMapFilter(filter)) : []), [all, filter]);
  const located = shown.filter((s) => s.lat !== null && s.lng !== null);
  const noLocation = shown.filter((s) => s.lat === null || s.lng === null);
  const activeFilters = (Object.keys(EMPTY) as (keyof Filter)[]).filter(
    (k) => filter[k] !== EMPTY[k],
  ).length;

  const markers = useMemo<MapMarkerData[]>(() => {
    const out: MapMarkerData[] = [];
    if (layers.has('shops')) {
      for (const s of shown) {
        if (s.lat === null || s.lng === null) continue;
        out.push({
          id: s.id,
          lat: s.lat,
          lng: s.lng,
          label: `${s.name} — ${t(`board.tone.${s.tone}`)}`,
          tone: SHOP_TONE[s.tone],
          size: s.sizeLevel === 3 ? 3 : s.sizeLevel === 2 ? 2 : 1,
          ring: s.sleeping,
        });
      }
    }
    if (layers.has('orders')) {
      for (const o of orders.data?.items ?? []) {
        out.push({
          id: `o:${o.id}`,
          lat: o.lat,
          lng: o.lng,
          label: `${o.number} · ${o.shopName}`,
          tone: 'primary',
          size: 1,
          icon: 'order',
        });
      }
    }
    const f = q.data?.factory;
    if (layers.has('factory') && f) {
      out.push({
        id: 'factory',
        lat: f.lat,
        lng: f.lng,
        label: f.name,
        tone: 'info',
        size: 3,
        icon: 'factory',
      });
    }
    return out;
  }, [layers, shown, orders.data, q.data?.factory, t]);

  const vehicles = useMemo<MapVehicle[]>(
    () =>
      layers.has('couriers')
        ? (live.data?.items ?? []).flatMap((c) =>
            c.position
              ? [
                  {
                    id: c.id,
                    lat: c.position.lat,
                    lng: c.position.lng,
                    label: c.name,
                    name: c.name.split(' ')[0] ?? c.name,
                    course: c.position.course,
                    tone: c.tone ?? 'free',
                  },
                ]
              : [],
          )
        : [],
    [layers, live.data],
  );

  const heat = useMemo<MapHeatPoint[]>(() => {
    if (!layers.has('heat')) return [];
    const max = Math.max(1, ...located.map((s) => s.monthlyVolume));
    return located.flatMap((s) =>
      s.monthlyVolume > 0 && s.lat !== null && s.lng !== null
        ? [{ id: s.id, lat: s.lat, lng: s.lng, weight: s.monthlyVolume / max }]
        : [],
    );
  }, [layers, located]);

  const toneCounts = useMemo(() => {
    const m = new Map<MapShopTone, number>();
    for (const s of shown) m.set(s.tone, (m.get(s.tone) ?? 0) + 1);
    return m;
  }, [shown]);

  const sel = selected ? (all?.find((s) => s.id === selected) ?? null) : null;
  const first = located[0];
  const toggle = (l: Layer) => {
    setLayers((prev) => {
      const next = new Set(prev);
      if (next.has(l)) next.delete(l);
      else next.add(l);
      return next;
    });
  };

  return (
    <>
      <PageHeader
        title={t('board.map.title')}
        subtitle={
          q.data
            ? t('board.map.subtitle', { shown: shown.length, total: q.data.items.length })
            : undefined
        }
        actions={<ExportButtons xlsx={mapExportPath(toMapFilter(filter))} name="magazinlar" />}
      />
      <PageBody className="space-y-3">
        <QueryState
          pending={q.isPending}
          error={q.isError ? q.error : null}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        >
          {() =>
            q.data ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    iconLeft={<SlidersHorizontal aria-hidden />}
                    onClick={() => {
                      setFiltersOpen(true);
                    }}
                  >
                    {t('board.map.filters')}
                    {activeFilters > 0 ? ` (${String(activeFilters)})` : ''}
                  </Button>
                  {LAYERS.map((l) => (
                    <Chip
                      key={l}
                      selected={layers.has(l)}
                      onSelectedChange={() => {
                        toggle(l);
                      }}
                      icon={LAYER_ICON[l]}
                      disabled={l === 'factory' && !q.data.factory}
                    >
                      {t(`board.map.layer.${l}`)}
                    </Chip>
                  ))}
                  {noLocation.length > 0 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      iconLeft={<MapPinOff aria-hidden />}
                      onClick={() => {
                        setNoLocOpen(true);
                      }}
                    >
                      {t('board.map.noLocationCount', { count: noLocation.length })}
                    </Button>
                  ) : null}
                </div>
                <ul
                  className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-2"
                  aria-label={t('board.map.legend')}
                >
                  {MAP_SHOP_TONES.map((tone) => (
                    <li key={tone} className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden
                        className={cn('size-2.5 rounded-full', SHOP_TONE_DOT[tone])}
                      />
                      {t(`board.tone.${tone}`)} · {toneCounts.get(tone) ?? 0}
                    </li>
                  ))}
                  <li className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden
                      className="size-2.5 rounded-full outline-2 outline-offset-1 outline-fg-3 outline-dashed"
                    />
                    {t('board.map.sleeping', { days: q.data.sleepDays })}
                  </li>
                </ul>
                <div className="relative">
                  <MapView
                    apiKey={MAPS_KEY}
                    center={
                      first?.lat && first.lng ? { lat: first.lat, lng: first.lng } : DEFAULT_CENTER
                    }
                    zoom={11}
                    markers={markers}
                    vehicles={vehicles}
                    heat={heat}
                    cluster
                    fitMarkers
                    selectedId={selected}
                    onMarkerClick={(id) => {
                      if (!id.startsWith('o:') && id !== 'factory') setSelected(id);
                    }}
                    labels={labels}
                    className="h-[calc(100dvh-16rem)] min-h-96"
                  />
                  {sel ? (
                    <ShopCard
                      shop={sel}
                      onClose={() => {
                        setSelected(null);
                      }}
                    />
                  ) : null}
                </div>
                <FilterSheet
                  open={filtersOpen}
                  onOpenChange={setFiltersOpen}
                  items={q.data.items}
                  value={filter}
                  onChange={setFilter}
                />
                <Sheet
                  open={noLocOpen}
                  onOpenChange={setNoLocOpen}
                  title={t('board.map.noLocationTitle')}
                  description={t('board.map.noLocationText')}
                >
                  <ul className="flex flex-col divide-y divide-border">
                    {noLocation.map((s) => (
                      <li key={s.id}>
                        <Link
                          to="/shops/$id"
                          params={{ id: s.id }}
                          className="flex min-h-12 flex-col justify-center py-2 hover:bg-surface-2"
                        >
                          <span className="text-sm font-semibold">{s.name}</span>
                          <span className="text-xs text-3">
                            {s.addressText} · {s.agentName ?? s.createdByName ?? '—'}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Sheet>
              </>
            ) : null
          }
        </QueryState>
      </PageBody>
    </>
  );
}

function ShopCard({ shop, onClose }: { shop: MapShop; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Card
      padding="md"
      elevation="lg"
      className="absolute inset-x-3 bottom-3 z-20 flex flex-col gap-2 sm:right-auto sm:w-96"
      role="dialog"
      aria-label={shop.name}
    >
      <div className="flex items-start gap-2">
        <span
          aria-hidden
          className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', SHOP_TONE_DOT[shop.tone])}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{shop.name}</p>
          <p className="truncate text-xs text-3">
            {shop.ownerFullName} · {shop.addressText}
          </p>
        </div>
        <button
          type="button"
          aria-label={t('board.close')}
          onClick={onClose}
          className="-m-2 grid size-11 shrink-0 place-items-center rounded-full text-3 hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
        >
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
        <dt className="text-xs text-3">{t('board.shop.debt')}</dt>
        <dd
          className={cn('text-right font-semibold', shop.debt > shop.creditLimit && 'text-danger')}
        >
          <Money value={shop.debt} />
        </dd>
        <dt className="text-xs text-3">{t('board.shop.volume')}</dt>
        <dd className="text-right font-semibold">
          <Money value={shop.monthlyVolume} />
        </dd>
        <dt className="text-xs text-3">{t('board.shop.lastOrder')}</dt>
        <dd className="text-right">{shop.lastOrderAt ? fmtDate(shop.lastOrderAt) : '—'}</dd>
        <dt className="text-xs text-3">{t('board.shop.agent')}</dt>
        <dd className="truncate text-right">{shop.agentName ?? shop.createdByName ?? '—'}</dd>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Link to="/shops/$id" params={{ id: shop.id }} className={buttonClass('primary', 'sm')}>
          {t('board.shop.open')}
        </Link>
        <a href={`tel:${shop.phone}`} className={buttonClass('secondary', 'sm')}>
          <Phone aria-hidden className="size-4" />
          {t('board.shop.call')}
        </a>
        {shop.lat !== null && shop.lng !== null ? (
          <NavigateButton to={{ lat: shop.lat, lon: shop.lng }} variant="secondary" size="sm">
            {t('board.shop.route')}
          </NavigateButton>
        ) : null}
      </div>
    </Card>
  );
}

function FilterSheet({
  open,
  onOpenChange,
  items,
  value,
  onChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  items: readonly MapShop[];
  value: Filter;
  onChange: (f: Filter) => void;
}) {
  const { t } = useTranslation();
  const regions = useMemo(() => uniq(items.map((s) => [s.region, s.region] as const)), [items]);
  const districts = useMemo(
    () =>
      uniq(
        items
          .filter((s) => !value.region || s.region === value.region)
          .map((s) => [s.district, s.district] as const),
      ),
    [items, value.region],
  );
  const priceLists = useMemo(
    () => uniq(items.map((s) => [String(s.priceListId), s.priceListName] as const)),
    [items],
  );
  const agents = useMemo(
    () =>
      uniq(
        items.flatMap((s) => [
          ...(s.agentId && s.agentName ? [[s.agentId, s.agentName] as const] : []),
          ...(s.createdById && s.createdByName ? [[s.createdById, s.createdByName] as const] : []),
        ]),
      ),
    [items],
  );
  const all = { value: ALL, label: t('board.map.all') };
  const set = (patch: Partial<Filter>) => {
    onChange({ ...value, ...patch });
  };
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('board.map.filters')}
      footer={
        <Button
          variant="secondary"
          fullWidth
          onClick={() => {
            onChange(EMPTY);
          }}
        >
          {t('board.map.reset')}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Input
          type="search"
          label={t('board.map.search')}
          value={value.q}
          onChange={(e) => {
            set({ q: e.target.value });
          }}
        />
        <Select
          label={t('board.map.region')}
          value={value.region || ALL}
          onValueChange={(v) => {
            set({ region: fromAll(v), district: '' });
          }}
          options={[all, ...regions]}
        />
        <Select
          label={t('board.map.district')}
          value={value.district || ALL}
          onValueChange={(v) => {
            set({ district: fromAll(v) });
          }}
          options={[all, ...districts]}
        />
        <Select
          label={t('board.map.status')}
          value={value.tone || ALL}
          onValueChange={(v) => {
            set({ tone: MAP_SHOP_TONES.find((x) => x === v) ?? '' });
          }}
          options={[all, ...MAP_SHOP_TONES.map((x) => ({ value: x, label: t(`board.tone.${x}`) }))]}
        />
        <Select
          label={t('board.map.agent')}
          value={value.agentId || ALL}
          onValueChange={(v) => {
            set({ agentId: fromAll(v) });
          }}
          options={[all, ...agents]}
        />
        <Select
          label={t('board.map.priceList')}
          value={value.priceListId || ALL}
          onValueChange={(v) => {
            set({ priceListId: fromAll(v) });
          }}
          options={[all, ...priceLists]}
        />
        <Select
          label={t('board.map.debt')}
          value={value.debt}
          onValueChange={(v) => {
            set({ debt: MAP_DEBT_FILTERS.find((x) => x === v) ?? 'any' });
          }}
          options={MAP_DEBT_FILTERS.map((x) => ({ value: x, label: t(`board.map.debtF.${x}`) }))}
        />
        <Select
          label={t('board.map.activity')}
          value={value.activity}
          onValueChange={(v) => {
            set({ activity: MAP_ACTIVITY_FILTERS.find((x) => x === v) ?? 'any' });
          }}
          options={MAP_ACTIVITY_FILTERS.map((x) => ({
            value: x,
            label: t(`board.map.activityF.${x}`),
          }))}
        />
        <Input
          label={t('board.map.minVolume')}
          inputMode="numeric"
          value={value.minVolume}
          onChange={(e) => {
            set({ minVolume: e.target.value.replace(/\D/g, '') });
          }}
        />
      </div>
      {items.length === 0 ? (
        <EmptyState icon={<Store aria-hidden />} title={t('board.map.empty')} />
      ) : null}
    </Sheet>
  );
}
