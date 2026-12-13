import { errorMessage, useSession } from '@barff/core';
import { formatUzPhone, type LiveCourier, type TrackingLive } from '@barff/shared';
import {
  DutyDot,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  MapView,
  Money,
  PageBody,
  PageHeader,
  SegmentedControl,
  Skeleton,
  buttonClass,
  cn,
  type MapLine,
  type MapMarkerData,
  type MapVehicle,
  type MapViewHandle,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Crosshair, Gauge, Phone } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { tashkentDay } from '../dispatch/api';
import { liveQuery, trailQuery } from './api';
import { useTrackingFormat } from './format';
import { DEFAULT_CENTER, MAPS_KEY, useMapLabels } from './map';
import { HistoryPane } from './HistoryPane';
import { ReportPane } from './ReportPane';

type Tab = 'live' | 'history' | 'report';
const TABS: readonly Tab[] = ['live', 'history', 'report'];

const TONE_DOT = {
  delivering: 'bg-success',
  free: 'bg-info',
  stopped: 'bg-fg-3',
  lost: 'bg-danger',
  overspeed: 'bg-warning',
} as const;

/**
 * Admin → Jonli kuzatuv (B15, docs/11 §4): kuryerlar telefondan kelgan joylashuv bo'yicha
 * xaritada (rang — holat, strelka — yo'nalish), kuzatib borish, bugungi iz, tarix pleyeri, hisobot.
 */
export function TrackingPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('live');
  return (
    <>
      <PageHeader title={t('tracking.title')} subtitle={t('tracking.subtitle')} />
      <PageBody className="space-y-4">
        <SegmentedControl
          aria-label={t('tracking.title')}
          value={tab}
          onValueChange={(v) => {
            const next = TABS.find((x) => x === v);
            if (next) setTab(next);
          }}
          items={TABS.map((x) => ({ value: x, label: t(`tracking.tabs.${x}`) }))}
        />
        {tab === 'live' ? <LivePane /> : tab === 'history' ? <HistoryPane /> : <ReportPane />}
      </PageBody>
    </>
  );
}

function LivePane() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery(liveQuery(session));

  if (q.isPending) {
    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]" aria-busy="true">
        <Skeleton className="h-[min(60dvh,32rem)] min-h-80 w-full" />
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      </div>
    );
  }
  if (q.isError) {
    return (
      <ErrorState
        title={t('tracking.loadError')}
        description={errorMessage(t, q.error)}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      />
    );
  }
  if (q.data.items.length === 0) {
    return (
      <EmptyState
        icon={<Icon.Courier aria-hidden />}
        title={t('tracking.empty.title')}
        description={t('tracking.empty.text')}
      />
    );
  }
  return <LiveView data={q.data} />;
}

function LiveView({ data }: { data: TrackingLive }) {
  const { t } = useTranslation();
  const session = useSession();
  const labels = useMapLabels();
  const mapRef = useRef<MapViewHandle>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [follow, setFollow] = useState(false);
  const now = Date.parse(data.serverTime);
  const current = data.items.find((c) => c.id === selected) ?? null;
  const trail = useQuery(trailQuery(session, selected ?? '', tashkentDay(), true));

  const vehicles = useMemo<MapVehicle[]>(
    () =>
      data.items.flatMap((c) =>
        c.position && c.tone
          ? [
              {
                id: c.id,
                lat: c.position.lat,
                lng: c.position.lng,
                course: c.position.course,
                tone: c.tone,
                name: c.name,
                label: `${c.name} · ${t(`tracking.tone.${c.tone}`)}`,
              },
            ]
          : [],
      ),
    [data.items, t],
  );

  // Tanlangan kuryer: buyurtma manzillari va ularga yo'nalish (to'g'ri chiziq), bugungi iz.
  const markers = useMemo<MapMarkerData[]>(
    () =>
      (current?.orders ?? []).map((o) => ({
        id: o.id,
        lat: o.lat,
        lng: o.lng,
        label: `${o.number} · ${o.shopName}`,
        tone: o.status === 'ON_THE_WAY' ? ('primary' as const) : ('muted' as const),
      })),
    [current],
  );
  const lines = useMemo<MapLine[]>(() => {
    const out: MapLine[] = [];
    if (trail.data && trail.data.points.length > 1) {
      out.push({
        id: 'trail',
        points: trail.data.points.map((p) => [p[0], p[1]] as const),
        tone: 'info',
        width: 4,
      });
    }
    const pos = current?.position;
    if (pos) {
      for (const o of current.orders.filter((x) => x.status === 'ON_THE_WAY')) {
        out.push({
          id: `route:${o.id}`,
          points: [
            [pos.lat, pos.lng],
            [o.lat, o.lng],
          ],
          tone: 'primary',
          width: 3,
          dashed: true,
        });
      }
    }
    return out;
  }, [trail.data, current]);

  // Kuzatib borish: har yangilanishda kuryer markazda.
  const followLat = follow ? current?.position?.lat : undefined;
  const followLng = follow ? current?.position?.lng : undefined;
  useEffect(() => {
    if (followLat !== undefined && followLng !== undefined) {
      mapRef.current?.flyTo(followLat, followLng);
    }
  }, [followLat, followLng]);

  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || vehicles.length === 0) return;
    const id = window.setTimeout(() => {
      fitted.current = true;
      mapRef.current?.fitPoints(vehicles);
    }, 300);
    return () => {
      window.clearTimeout(id);
    };
  }, [vehicles]);

  const pick = (id: string) => {
    const c = data.items.find((x) => x.id === id);
    setSelected(id);
    if (c?.position) mapRef.current?.flyTo(c.position.lat, c.position.lng, 15);
  };

  const first = vehicles[0];
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="relative lg:sticky lg:top-4">
        <MapView
          apiKey={MAPS_KEY}
          center={first ? { lat: first.lat, lng: first.lng } : DEFAULT_CENTER}
          zoom={12}
          vehicles={vehicles}
          selectedVehicleId={selected}
          onVehicleClick={pick}
          markers={markers}
          lines={lines}
          mapRef={mapRef}
          labels={labels}
          className="h-[min(60dvh,34rem)] min-h-80 lg:h-[calc(100dvh-14rem)]"
        />
        {current?.position ? (
          <Button
            size="sm"
            variant={follow ? 'primary' : 'secondary'}
            className="absolute left-3 top-3 z-10 shadow-md"
            aria-pressed={follow}
            iconLeft={<Crosshair aria-hidden className="size-4" />}
            onClick={() => {
              setFollow((f) => !f);
            }}
          >
            {follow ? t('tracking.stopFollow') : t('tracking.follow')}
          </Button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 lg:max-h-[calc(100dvh-14rem)] lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
        {current ? (
          <CourierDetail
            courier={current}
            now={now}
            trailKm={trail.data?.distanceKm ?? null}
            onClose={() => {
              setSelected(null);
              setFollow(false);
            }}
          />
        ) : null}
        <ul className="flex flex-col gap-2" aria-label={t('nav.couriers')}>
          {data.items.map((c) => (
            <li key={c.id}>
              <CourierRow
                courier={c}
                now={now}
                selected={c.id === selected}
                overspeedKmh={data.overspeedKmh}
                onPick={() => {
                  pick(c.id);
                }}
              />
            </li>
          ))}
        </ul>
        <AlertsCard alerts={data.alerts} now={now} />
      </div>
    </div>
  );
}

function CourierRow({
  courier: c,
  now,
  selected,
  overspeedKmh,
  onPick,
}: {
  courier: LiveCourier;
  now: number;
  selected: boolean;
  overspeedKmh: number;
  onPick: () => void;
}) {
  const { t } = useTranslation();
  const f = useTrackingFormat();
  const onWay = c.orders.filter((o) => o.status === 'ON_THE_WAY').length;
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={selected}
      className={cn(
        'flex min-h-16 w-full items-center gap-3 rounded-lg border bg-surface p-3 text-left transition-colors duration-(--dur) hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none',
        selected ? 'border-primary ring-2 ring-primary-ring' : 'border-border',
      )}
    >
      <span
        aria-hidden
        className={cn('size-3 shrink-0 rounded-full', c.tone ? TONE_DOT[c.tone] : 'bg-surface-3')}
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold">{c.name}</span>
        <span className="flex min-w-0 items-center gap-1.5 truncate text-xs text-2">
          <DutyDot status={c.status} />
          {t(`tracking.status.${c.status}`)}
          {c.tone ? ` · ${t(`tracking.tone.${c.tone}`)}` : ''}
          {c.position ? ` · ${f.ago(c.position.recordedAt, now)}` : ''}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end text-xs text-2 tabular-nums">
        {c.position?.speedKmh !== null && c.position?.speedKmh !== undefined ? (
          <span
            className={cn(
              'inline-flex items-center gap-1',
              c.position.speedKmh > overspeedKmh && 'font-semibold text-warning',
            )}
          >
            <Gauge aria-hidden className="size-3.5" />
            {t('tracking.speed', { kmh: Math.round(c.position.speedKmh) })}
          </span>
        ) : null}
        {c.orders.length > 0 ? (
          <span>
            {onWay}/{c.orders.length}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function CourierDetail({
  courier: c,
  now,
  trailKm,
  onClose,
}: {
  courier: LiveCourier;
  now: number;
  trailKm: number | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useTrackingFormat();
  return (
    <Card className="flex flex-col gap-3" aria-live="polite">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-bold">{c.name}</p>
          <p className="flex items-center gap-1.5 text-sm text-2">
            {c.vehicle ?? ''}
            {c.vehicle ? ' · ' : ''}
            <DutyDot status={c.status} />
            {t(`tracking.status.${c.status}`)}
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>
          {t('liveTrack.close')}
        </Button>
      </div>
      <p className="text-sm">
        {c.position
          ? t('tracking.lastSeen', { ago: f.ago(c.position.recordedAt, now) })
          : t('tracking.noPosition')}
      </p>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-md bg-surface-2 p-2">
          <p className="text-xs text-2">{t('tracking.cash')}</p>
          <Money value={c.cashToCollect} className="font-semibold" />
        </div>
        <div className="rounded-md bg-surface-2 p-2">
          <p className="text-xs text-2">{t('tracking.trailToday')}</p>
          <p className="font-semibold tabular-nums">{trailKm === null ? '—' : f.km(trailKm)}</p>
        </div>
      </div>
      <p className="text-sm text-2">{t('tracking.deliveredToday', { count: c.deliveredToday })}</p>
      <div>
        <p className="mb-1 text-sm font-semibold">{t('tracking.orders')}</p>
        {c.orders.length === 0 ? (
          <p className="text-sm text-2">{t('tracking.noOrders')}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {c.orders.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  <span className="font-semibold tabular-nums">{o.number}</span> · {o.shopName}
                </span>
                <span className="shrink-0 text-xs text-2 tabular-nums">
                  {o.distanceM === null ? '' : f.km(o.distanceM / 1000)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {c.phone ? (
        <a href={`tel:${c.phone}`} className={buttonClass('secondary', 'md', true)}>
          <Phone aria-hidden className="size-4" />
          {t('tracking.call')} · {formatUzPhone(c.phone)}
        </a>
      ) : null}
    </Card>
  );
}

function AlertsCard({ alerts, now }: { alerts: TrackingLive['alerts']; now: number }) {
  const { t } = useTranslation();
  const f = useTrackingFormat();
  return (
    <Card className="flex flex-col gap-2">
      <p className="flex items-center gap-2 font-semibold">
        <AlertTriangle aria-hidden className="size-4 text-warning" />
        {t('tracking.alerts.title')}
      </p>
      {alerts.length === 0 ? (
        <p className="text-sm text-2">{t('tracking.alerts.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {alerts.map((a) => (
            <li key={a.id} className="flex items-start justify-between gap-2">
              <span className="min-w-0">
                <span className="font-semibold">{a.courierName}</span> —{' '}
                {t(`tracking.alerts.${a.type}`)}
                {a.orderNumber ? ` (${a.orderNumber})` : ''}
              </span>
              <span className="shrink-0 text-xs text-2">{f.ago(a.createdAt, now)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
