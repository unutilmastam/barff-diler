import { useAuth, useSession } from '@barff/core';
import { formatMoney, type AttentionKind, type Dashboard } from '@barff/shared';
import {
  Card,
  EmptyState,
  MapView,
  Money,
  PageBody,
  PageHeader,
  SegmentedControl,
  StatCard,
  actionTileClass,
  buttonClass,
  cn,
  type MapMarkerData,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  Activity,
  AlarmClock,
  Boxes,
  ChartColumn,
  CircleAlert,
  CircleCheck,
  PackageOpen,
  PackagePlus,
  Rocket,
  Scale,
  ShoppingCart,
  Store,
  TrendingUp,
  Truck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '../finance/common';
import { fmtDate } from '../finance/format';
import { dashboardQuery } from './api';
import {
  DEFAULT_CENTER,
  MAPS_KEY,
  SHOP_TONE,
  flavorDot,
  fmtTime,
  isShopTone,
  useMapLabels,
} from './format';

/** Admin bosh sahifasi (docs/06 §2): KPI, sotuv grafigi, top, "Diqqat talab", mini-xarita. */
export function DashboardPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const session = useSession();
  const [days, setDays] = useState<7 | 30>(7);
  const q = useQuery(dashboardQuery(session, days));
  return (
    <>
      <PageHeader
        title={t('board.dashboard.title', { name: user?.fullName.split(' ')[0] ?? '' })}
        subtitle={t('board.dashboard.subtitle')}
      />
      <PageBody className="space-y-4">
        <QueryState
          pending={q.isPending}
          error={q.isError ? q.error : null}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        >
          {() =>
            q.data ? (
              <div className="flex flex-col gap-4">
                <Kpis d={q.data} />
                <div className="grid gap-4 lg:grid-cols-3">
                  <Card padding="lg" className="flex flex-col gap-3 lg:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-heading text-lg font-bold">
                        {t('board.dashboard.chart')}
                      </h2>
                      <SegmentedControl
                        aria-label={t('board.dashboard.chart')}
                        size="sm"
                        value={String(days)}
                        onValueChange={(v) => {
                          setDays(v === '30' ? 30 : 7);
                        }}
                        items={[
                          { value: '7', label: t('board.dashboard.days', { count: 7 }) },
                          { value: '30', label: t('board.dashboard.days', { count: 30 }) },
                        ]}
                      />
                    </div>
                    <SalesChart series={q.data.series} />
                  </Card>
                  <StatusDonut kpi={q.data.kpi} />
                </div>
                <div className="grid gap-4 lg:grid-cols-3">
                  <AttentionCard items={q.data.attention} />
                  <TopShops items={q.data.topShops} />
                  <TopProducts items={q.data.topProducts} />
                </div>
                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="lg:col-span-2">
                    <MiniMap map={q.data.map} />
                  </div>
                  <QuickActions />
                </div>
              </div>
            ) : null
          }
        </QueryState>
      </PageBody>
    </>
  );
}

/** Bugun va kecha (oxirgi ikki kun) — o'zgarish foizi; kecha 0 bo'lsa — yo'q. */
function dayOverDay(values: readonly number[]): number | null {
  const today = values.at(-1);
  const yesterday = values.at(-2);
  if (today === undefined || yesterday === undefined || yesterday === 0) return null;
  return Math.round(((today - yesterday) / yesterday) * 100);
}

function Kpis({ d }: { d: Dashboard }) {
  const { t } = useTranslation();
  const k = d.kpi;
  const sales = d.series.map((p) => p.sales);
  const delivered = d.series.map((p) => p.delivered);
  const salesDelta = dayOverDay(sales);
  const deliveredDelta = dayOverDay(delivered);
  const pct = (v: number) => `${v > 0 ? '+' : ''}${String(v)}%`;
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <StatCard
        label={t('board.kpi.newOrders')}
        value={k.newOrders}
        icon={<ShoppingCart />}
        tone={k.newOrders > 0 ? 'warning' : 'primary'}
      />
      <StatCard label={t('board.kpi.inWarehouse')} value={k.inWarehouse} icon={<Boxes />} />
      <StatCard label={t('board.kpi.onTheWay')} value={k.onTheWay} icon={<Truck />} tone="info" />
      <StatCard
        label={t('board.kpi.todaySales')}
        value={<Money value={k.todaySales} short animate />}
        icon={<TrendingUp />}
        tone="done"
        trend={sales}
        delta={
          salesDelta === null
            ? t('board.kpi.todayOrders', { count: k.todayOrders })
            : t('board.dashboard.vsYesterday', { value: pct(salesDelta) })
        }
        deltaTone={salesDelta === null ? 'neutral' : salesDelta < 0 ? 'negative' : 'positive'}
      />
      <StatCard
        label={t('board.kpi.todayDelivered')}
        value={<Money value={k.todayDelivered} short animate />}
        icon={<CircleCheck />}
        tone="info"
        trend={delivered}
        {...(deliveredDelta === null
          ? {}
          : {
              delta: t('board.dashboard.vsYesterday', { value: pct(deliveredDelta) }),
              deltaTone: deliveredDelta < 0 ? ('negative' as const) : ('positive' as const),
            })}
      />
      <StatCard
        label={t('board.kpi.debt')}
        value={<Money value={k.debtTotal} short animate />}
        icon={<Scale />}
        tone="warning"
      />
      <StatCard
        label={t('board.kpi.activeShops')}
        value={k.activeShops}
        icon={<Store />}
        tone="confirmed"
      />
      <Link
        to="/activity"
        className={cn(
          actionTileClass('purple'),
          'min-h-0 flex-row gap-2.5 text-[15px] [&_svg]:size-5.5',
        )}
      >
        <Activity aria-hidden className="size-4.5" />
        {t('board.dashboard.toActivity')}
      </Link>
    </div>
  );
}

/** Kunlik sotuv (buyurtma) va yetkazilgan — sof SVG ustunlar. */
function SalesChart({ series }: { series: Dashboard['series'] }) {
  const { t } = useTranslation();
  if (series.every((d) => d.sales === 0 && d.delivered === 0)) {
    return (
      <EmptyState
        icon={<TrendingUp aria-hidden />}
        title={t('board.dashboard.chartEmpty')}
        className="py-8"
      />
    );
  }
  const W = 720;
  const H = 200;
  const pad = 6;
  const n = series.length;
  const max = Math.max(1, ...series.map((d) => Math.max(d.sales, d.delivered)));
  const slot = (W - pad * 2) / n;
  const bw = Math.max(1, Math.min(26, slot / 2.5));
  const y = (v: number) => H - pad - (Math.max(v, 0) / max) * (H - pad * 2);
  const first = series[0];
  const last = series[n - 1];
  return (
    <figure className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-3 text-xs text-2">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-full bg-primary" />
          {t('board.dashboard.sales')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-full bg-info" />
          {t('board.dashboard.delivered')}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${String(W)} ${String(H)}`}
        className="h-52 w-full"
        preserveAspectRatio="none"
        role="img"
        aria-label={t('board.dashboard.chart')}
      >
        <defs>
          <linearGradient id="bar-sales" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: 'var(--brf-400)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--brf-600)' }} />
          </linearGradient>
          <linearGradient id="bar-delivered" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: 'var(--info)', stopOpacity: 0.55 }} />
            <stop offset="100%" style={{ stopColor: 'var(--info)' }} />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line
            key={f}
            x1={0}
            x2={W}
            y1={pad + (H - pad * 2) * f}
            y2={pad + (H - pad * 2) * f}
            className="stroke-border"
            strokeDasharray="4 6"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {series.map((d, i) => {
          const x = pad + slot * i + slot / 2;
          return (
            <g key={d.date}>
              <title>
                {`${fmtDate(d.date)}: ${t('board.dashboard.sales')} ${formatMoney(d.sales)}, ${t('board.dashboard.delivered')} ${formatMoney(d.delivered)}`}
              </title>
              <rect
                x={x - bw - 1.5}
                y={y(d.sales)}
                width={bw}
                height={H - pad - y(d.sales)}
                rx={Math.min(6, bw / 2)}
                fill="url(#bar-sales)"
              />
              <rect
                x={x + 1.5}
                y={y(d.delivered)}
                width={bw}
                height={H - pad - y(d.delivered)}
                rx={Math.min(6, bw / 2)}
                fill="url(#bar-delivered)"
              />
            </g>
          );
        })}
      </svg>
      {n <= 14 ? (
        <figcaption className="flex text-xs text-3 tabular-nums">
          {series.map((d) => (
            <span key={d.date} className="flex-1 text-center">
              {`${d.date.slice(8, 10)}.${d.date.slice(5, 7)}`}
            </span>
          ))}
        </figcaption>
      ) : first && last ? (
        <figcaption className="flex justify-between text-xs text-3 tabular-nums">
          <span>{fmtDate(first.date)}</span>
          <span>{fmtDate(last.date)}</span>
        </figcaption>
      ) : null}
    </figure>
  );
}

/** Faol buyurtmalar holati — halqa diagramma (namuna dizayn). */
function StatusDonut({ kpi }: { kpi: Dashboard['kpi'] }) {
  const { t } = useTranslation();
  const parts = [
    { key: 'newOrders', value: kpi.newOrders, color: 'var(--st-new)', dot: 'bg-st-new' },
    {
      key: 'inWarehouse',
      value: kpi.inWarehouse,
      color: 'var(--st-picking)',
      dot: 'bg-st-picking',
    },
    { key: 'onTheWay', value: kpi.onTheWay, color: 'var(--st-way)', dot: 'bg-st-way' },
  ] as const;
  const total = parts.reduce((a, p) => a + p.value, 0);
  const R = 42;
  const C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <Card padding="lg" className="flex flex-col gap-4">
      <h2 className="font-heading text-lg font-bold">{t('board.dashboard.byStatus')}</h2>
      <div className="flex flex-1 flex-wrap items-center justify-center gap-6">
        <div className="relative size-40 shrink-0">
          <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
            <circle
              cx={50}
              cy={50}
              r={R}
              fill="none"
              strokeWidth={12}
              className="stroke-surface-2"
            />
            {total > 0
              ? parts.map((p) => {
                  const len = (p.value / total) * C;
                  const el = (
                    <circle
                      key={p.key}
                      cx={50}
                      cy={50}
                      r={R}
                      fill="none"
                      strokeWidth={12}
                      strokeDasharray={`${String(Math.max(0, len - 1.5))} ${String(C)}`}
                      strokeDashoffset={-acc}
                      strokeLinecap="round"
                      style={{ stroke: p.color }}
                    />
                  );
                  acc += len;
                  return el;
                })
              : null}
          </svg>
          <div className="absolute inset-0 grid place-items-center text-center">
            <div>
              <div className="font-heading text-[28px] leading-8 font-extrabold tabular-nums">
                {total}
              </div>
              <div className="text-xs font-medium text-3">{t('board.dashboard.total')}</div>
            </div>
          </div>
        </div>
        <ul className="flex min-w-36 flex-col gap-2.5 text-sm">
          {parts.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', p.dot)} />
              <span className="flex-1 text-2">{t(`board.kpi.${p.key}`)}</span>
              <span className="font-bold tabular-nums">
                {total > 0 ? Math.round((p.value / total) * 100) : 0}%
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

const ATTENTION_ICON: Record<AttentionKind, LucideIcon> = {
  NEW_STALE: AlarmClock,
  PICK_ISSUE: PackageOpen,
  NOT_ACCEPTED: Truck,
  OVER_LIMIT: Scale,
  LOW_STOCK: Boxes,
};

function AttentionCard({ items }: { items: Dashboard['attention'] }) {
  const { t } = useTranslation();
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-heading text-base font-bold">
        <CircleAlert aria-hidden className="size-4.5 text-danger" />
        {t('board.attention.title')}
        {items.length > 0 ? (
          <span className="rounded-full bg-danger-soft px-2 text-xs text-danger">
            {items.length}
          </span>
        ) : null}
      </h2>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-3">
          <CircleCheck aria-hidden className="size-4 text-success" />
          {t('board.attention.none')}
        </p>
      ) : (
        <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto">
          {items.map((a) => {
            const I = ATTENTION_ICON[a.kind];
            const body = (
              <>
                <I aria-hidden className="mt-0.5 size-4.5 shrink-0 text-warning" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{a.title}</span>
                  <span className="block text-xs text-3">
                    {t(`board.attention.${a.kind}`)}
                    {a.subtitle ? ` · ${a.subtitle}` : ''}
                    {a.at ? ` · ${fmtTime(a.at)}` : ''}
                  </span>
                </span>
              </>
            );
            const cls =
              'flex min-h-11 items-start gap-2 rounded-md px-2 py-1.5 hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none';
            return (
              <li key={`${a.kind}:${a.id}`}>
                {a.kind === 'OVER_LIMIT' ? (
                  <Link to="/shops/$id" params={{ id: a.id }} className={cls}>
                    {body}
                  </Link>
                ) : a.kind === 'LOW_STOCK' ? (
                  <Link to="/warehouse" className={cls}>
                    {body}
                  </Link>
                ) : (
                  <Link to="/orders/$id" params={{ id: a.id }} className={cls}>
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function TopShops({ items }: { items: Dashboard['topShops'] }) {
  const { t } = useTranslation();
  const max = Math.max(1, ...items.map((s) => s.total));
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-heading text-base font-bold">
        <Store aria-hidden className="size-4.5 text-3" />
        {t('board.dashboard.topShops')}
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-3">{t('board.dashboard.noSales')}</p>
      ) : (
        <ol className="flex flex-col gap-2.5">
          {items.map((s, i) => (
            <li key={s.id} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <Link
                  to="/shops/$id"
                  params={{ id: s.id }}
                  className="min-w-0 truncate font-medium hover:underline"
                >
                  {i + 1}. {s.name}
                </Link>
                <Money value={s.total} short className="shrink-0 font-semibold" />
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${String(Math.round((s.total / max) * 100))}%` }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/** Top mahsulotlar — ta'm ranglarida. */
function TopProducts({ items }: { items: Dashboard['topProducts'] }) {
  const { t } = useTranslation();
  const max = Math.max(1, ...items.map((s) => s.total));
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-heading text-base font-bold">
        <Boxes aria-hidden className="size-4.5 text-3" />
        {t('board.dashboard.topProducts')}
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-3">{t('board.dashboard.noSales')}</p>
      ) : (
        <ol className="flex flex-col gap-2.5">
          {items.map((p) => (
            <li key={p.id} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 truncate font-medium">{p.name}</span>
                <span className="shrink-0 text-xs text-3 tabular-nums">
                  {t('board.dashboard.packs', { count: p.packs })} ·{' '}
                  <Money value={p.total} short className="font-semibold text-1" />
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div
                  className={cn('h-full rounded-full', flavorDot(p.flavor))}
                  style={{ width: `${String(Math.round((p.total / max) * 100))}%` }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/** Tezkor amallar (namuna: Quick Actions) — mavjud bo'limlarga to'g'ridan-to'g'ri. */
function QuickActions() {
  const { t } = useTranslation();
  const items = [
    { to: '/products', label: t('board.dashboard.quickProduct'), icon: PackagePlus, tone: 'blue' },
    { to: '/shops', label: t('board.dashboard.quickShop'), icon: Store, tone: 'purple' },
    { to: '/users', label: t('board.dashboard.quickStaff'), icon: Users, tone: 'green' },
    { to: '/reports', label: t('board.dashboard.quickReports'), icon: ChartColumn, tone: 'orange' },
  ] as const;
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-heading text-base font-bold">
        <Rocket aria-hidden className="size-5 text-primary" />
        {t('board.dashboard.quick')}
      </h2>
      <div className="grid grid-cols-2 gap-3">
        {items.map(({ to, label, icon: I, tone }) => (
          <Link key={to} to={to} className={cn(actionTileClass(tone), 'min-h-24 text-sm')}>
            <I aria-hidden />
            {label}
          </Link>
        ))}
      </div>
    </Card>
  );
}

function MiniMap({ map }: { map: Dashboard['map'] }) {
  const { t } = useTranslation();
  const labels = useMapLabels();
  const markers = useMemo<MapMarkerData[]>(
    () =>
      map.points.map((p) => ({
        id: p.id,
        lat: p.lat,
        lng: p.lng,
        label: '',
        tone: isShopTone(p.tone) ? SHOP_TONE[p.tone] : 'primary',
        size: 1,
      })),
    [map.points],
  );
  const first = markers[0];
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-base font-bold">
          {t('board.dashboard.map', { count: map.total })}
        </h2>
        <Link to="/map" className={buttonClass('secondary', 'sm')}>
          {t('board.dashboard.openMap')}
        </Link>
      </div>
      {map.noLocation > 0 ? (
        <p className="text-xs text-3">
          {t('board.map.noLocationCount', { count: map.noLocation })}
        </p>
      ) : null}
      <MapView
        apiKey={MAPS_KEY}
        center={first ? { lat: first.lat, lng: first.lng } : DEFAULT_CENTER}
        zoom={11}
        markers={markers}
        cluster
        fitMarkers
        interactive={false}
        labels={labels}
        className="h-64"
      />
    </Card>
  );
}
