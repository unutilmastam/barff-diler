import { errorMessage, useSession } from '@barff/core';
import type { Trail } from '@barff/shared';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  MapView,
  SegmentedControl,
  Select,
  Skeleton,
  StatCard,
  type MapLine,
  type MapMarkerData,
  type MapVehicle,
  type MapViewHandle,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { History, Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { tashkentDay } from '../dispatch/api';
import { liveQuery, trailQuery } from './api';
import { clockText, positionAt, useTrackingFormat } from './format';
import { DEFAULT_CENTER, MAPS_KEY, useMapLabels } from './map';

const SPEEDS = ['10', '30', '60'] as const;

/** Tarix: kun bo'yicha iz, to'xtashlar, yetkazishlar va pleyer (×10/×30/×60). */
export function HistoryPane() {
  const { t } = useTranslation();
  const session = useSession();
  const live = useQuery(liveQuery(session));
  const [courierId, setCourierId] = useState('');
  const [date, setDate] = useState(() => tashkentDay());
  const trail = useQuery(trailQuery(session, courierId, date));

  const options = (live.data?.items ?? []).map((c) => ({ value: c.id, label: c.name }));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <Select
          label={t('tracking.history.courier')}
          placeholder={t('tracking.history.pickCourier')}
          options={options}
          value={courierId || undefined}
          onValueChange={setCourierId}
        />
        <Input
          type="date"
          label={t('tracking.history.date')}
          value={date}
          max={tashkentDay()}
          onChange={(e) => {
            if (e.target.value) setDate(e.target.value);
          }}
        />
      </div>
      {courierId === '' ? (
        <EmptyState
          icon={<History aria-hidden />}
          title={t('tracking.history.pickCourier')}
          description={t('tracking.subtitle')}
        />
      ) : trail.isPending ? (
        <Skeleton className="h-[min(60dvh,32rem)] min-h-80 w-full" aria-busy="true" />
      ) : trail.isError ? (
        <ErrorState
          title={t('tracking.loadError')}
          description={errorMessage(t, trail.error)}
          onRetry={() => void trail.refetch()}
          retrying={trail.isFetching}
        />
      ) : trail.data.points.length === 0 ? (
        <EmptyState
          icon={<History aria-hidden />}
          title={t('tracking.history.empty.title')}
          description={t('tracking.history.empty.text')}
        />
      ) : (
        <TrailView key={`${courierId}:${date}`} trail={trail.data} />
      )}
    </div>
  );
}

function TrailView({ trail }: { trail: Trail }) {
  const { t } = useTranslation();
  const f = useTrackingFormat();
  const labels = useMapLabels();
  const mapRef = useRef<MapViewHandle>(null);
  const start = trail.points[0]?.[2] ?? 0;
  const end = trail.points.at(-1)?.[2] ?? start;
  const [at, setAt] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>('30');

  // Pleyer: real vaqtdan ×N tez; oxiriga yetganda to'xtaydi.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let prev = performance.now();
    const k = Number(speed);
    const step = (now: number) => {
      const dt = now - prev;
      prev = now;
      setAt((cur) => {
        const next = Math.min(end, cur + dt * k);
        if (next >= end) setPlaying(false);
        return next;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
    };
  }, [playing, speed, end]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      mapRef.current?.fitPoints(trail.points.map((p) => ({ lat: p[0], lng: p[1] })));
    }, 300);
    return () => {
      window.clearTimeout(id);
    };
  }, [trail]);

  const pos = positionAt(trail.points, at);
  const lines = useMemo<MapLine[]>(
    () => [
      {
        id: 'trail',
        points: trail.points.map((p) => [p[0], p[1]] as const),
        tone: 'info',
        width: 4,
      },
    ],
    [trail],
  );
  const markers = useMemo<MapMarkerData[]>(
    () =>
      trail.deliveries.flatMap((d, i) =>
        d.lat !== null && d.lng !== null
          ? [
              {
                id: `d${String(i)}`,
                lat: d.lat,
                lng: d.lng,
                label: `${d.number} · ${d.shopName}`,
                tone: d.status === 'DELIVERED' ? ('primary' as const) : ('danger' as const),
              },
            ]
          : [],
      ),
    [trail],
  );
  const vehicles = useMemo<MapVehicle[]>(
    () =>
      pos
        ? [
            {
              id: 'player',
              lat: pos.lat,
              lng: pos.lng,
              course: pos.course,
              tone: 'delivering',
              label: clockText(at),
            },
          ]
        : [],
    [pos, at],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label={t('tracking.history.distance')} value={f.km(trail.distanceKm)} />
        <StatCard
          label={t('tracking.history.moving')}
          value={f.duration(trail.movingSec)}
          tone="primary"
        />
        <StatCard
          label={t('tracking.history.stopped')}
          value={f.duration(trail.stoppedSec)}
          tone="warning"
        />
      </div>
      <MapView
        apiKey={MAPS_KEY}
        center={
          trail.points[0] ? { lat: trail.points[0][0], lng: trail.points[0][1] } : DEFAULT_CENTER
        }
        zoom={13}
        lines={lines}
        markers={markers}
        vehicles={vehicles}
        mapRef={mapRef}
        labels={labels}
        className="h-[min(60dvh,32rem)] min-h-80"
      />
      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            iconLeft={
              playing ? (
                <Pause aria-hidden className="size-4" />
              ) : (
                <Play aria-hidden className="size-4" />
              )
            }
            onClick={() => {
              if (!playing && at >= end) setAt(start);
              setPlaying((p) => !p);
            }}
          >
            {playing ? t('tracking.history.pause') : t('tracking.history.play')}
          </Button>
          <SegmentedControl
            aria-label={t('tracking.history.speed')}
            value={speed}
            onValueChange={(v) => {
              const next = SPEEDS.find((s) => s === v);
              if (next) setSpeed(next);
            }}
            items={SPEEDS.map((s) => ({ value: s, label: `×${s}` }))}
          />
          <span className="font-semibold tabular-nums" aria-live="off">
            {clockText(at)}
            {pos?.kmh !== null && pos?.kmh !== undefined
              ? ` · ${t('tracking.speed', { kmh: Math.round(pos.kmh) })}`
              : ''}
          </span>
        </div>
        <input
          type="range"
          aria-label={t('tracking.history.position')}
          min={start}
          max={end}
          step={1000}
          value={at}
          onChange={(e) => {
            setPlaying(false);
            setAt(Number(e.target.value));
          }}
          className="h-11 w-full accent-primary"
        />
      </Card>
      <div className="grid gap-3 md:grid-cols-2">
        <Card className="flex flex-col gap-2">
          <p className="font-semibold">
            {t('tracking.history.stops')} ({trail.stops.length})
          </p>
          <ul className="flex flex-col gap-1 text-sm">
            {trail.stops.map((s) => (
              <li key={s.from} className="flex justify-between gap-2 tabular-nums">
                <button
                  type="button"
                  className="min-h-11 text-left text-primary underline-offset-2 hover:underline focus-visible:shadow-ring focus-visible:outline-none"
                  onClick={() => {
                    setPlaying(false);
                    setAt(Date.parse(s.from));
                    mapRef.current?.flyTo(s.lat, s.lng, 16);
                  }}
                >
                  {clockText(Date.parse(s.from))}–{clockText(Date.parse(s.to))}
                </button>
                <span className="self-center text-2">{f.duration(s.durationSec)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="flex flex-col gap-2">
          <p className="font-semibold">
            {t('tracking.history.deliveries')} ({trail.deliveries.length})
          </p>
          <ul className="flex flex-col gap-1 text-sm">
            {trail.deliveries.map((d) => (
              <li key={`${d.number}:${d.at}`} className="flex justify-between gap-2">
                <span className="min-w-0 truncate">
                  <span className="font-semibold tabular-nums">{d.number}</span> · {d.shopName}
                </span>
                <span className="shrink-0 text-2 tabular-nums">{clockText(Date.parse(d.at))}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
