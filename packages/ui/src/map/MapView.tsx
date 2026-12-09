/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment --
   ymaps3 klasslari skript orqali ish vaqtida yuklanadi (`typeof ymaps3`), tur paketi bilan bir xil. */
import type { YMap, YMapMarker } from '@yandex/ymaps3-types';
import { LocateFixed, MapPinOff, Minus, Plus } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../components/Button';
import { Skeleton } from '../components/States';
import { Icon } from '../icons';
import { cn } from '../lib/cn';
import { useTheme } from '../theme/ThemeProvider';
import { boundsOf, clusterPoints, type GeoPoint } from './clusters';
import { loadYmaps, type Ymaps } from './loadYmaps';
import { mapCustomization } from './mapStyle';

export type MarkerTone = 'primary' | 'muted' | 'danger';

export interface MapMarkerData extends GeoPoint {
  /** Ekran o'quvchi va tanlanganda ko'rinadigan nom. */
  label: string;
  tone?: MarkerTone;
}

export interface MapViewHandle {
  flyTo: (lat: number, lng: number, zoom?: number) => void;
}

export interface MapMoveState {
  lat: number;
  lng: number;
  zoom: number;
  /** Xarita hozir harakatlanyaptimi (sudrash/animatsiya). */
  moving: boolean;
}

export interface MapViewLabels {
  zoomIn: string;
  zoomOut: string;
  locate: string;
  unavailableTitle: string;
  noKeyText: string;
  failedText: string;
  retry: string;
  cluster: (n: number) => string;
  me: string;
}

const DEFAULT_LABELS: MapViewLabels = {
  zoomIn: 'Yaqinlashtirish',
  zoomOut: 'Uzoqlashtirish',
  locate: 'Mening joyim',
  unavailableTitle: 'Xarita yuklanmadi',
  noKeyText: "Xarita kaliti sozlanmagan. Manzil va ro'yxat ishlayveradi.",
  failedText: "Internet yoki xarita xizmati bilan muammo. Qayta urinib ko'ring.",
  retry: 'Qayta urinish',
  cluster: (n) => `${String(n)} ta magazin`,
  me: 'Siz shu yerdasiz',
};

export interface MapViewProps {
  apiKey: string | undefined;
  center: { lat: number; lng: number };
  zoom?: number;
  markers?: readonly MapMarkerData[];
  selectedId?: string | null;
  onMarkerClick?: (id: string) => void;
  /** Klasterlash (ko'p magazin). */
  cluster?: boolean;
  /** Ilk yuklanishda barcha markerlarni sig'dirish. */
  fitMarkers?: boolean;
  me?: { lat: number; lng: number; accuracy?: number } | null;
  /** "Mening joyim" tugmasi bosilganda (berilmasa tugma yo'q). */
  onLocate?: () => void;
  onMove?: (state: MapMoveState) => void;
  /** Mini-xarita: sudrash, zoom va boshqaruvlar o'chiq. */
  interactive?: boolean;
  mapRef?: Ref<MapViewHandle>;
  labels?: Partial<MapViewLabels>;
  className?: string;
  /** Xarita ustidagi qatlam (AddressPicker pini). */
  children?: ReactNode;
  /** Xarita yuklanmasa (kalit yo'q, offline) — chaqiriladi. */
  onUnavailable?: () => void;
}

type LoadState =
  { status: 'loading' } | { status: 'ready'; y: Ymaps } | { status: 'error'; noKey: boolean };

const glassButton =
  'flex size-11 items-center justify-center rounded-full border border-border bg-bg-elevated/85 text-1 shadow-md backdrop-blur-md transition-colors duration-(--dur) hover:bg-bg-elevated focus-visible:shadow-ring focus-visible:outline-none [&_svg]:size-5';

/** Magazin markeri: soyali pin, tanlanganda kattalashadi (docs/13 §7). */
function ShopPin({
  tone = 'primary',
  selected,
}: {
  tone?: MarkerTone | undefined;
  selected: boolean;
}) {
  return (
    <span
      className={cn(
        'flex size-10 -translate-x-1/2 -translate-y-full items-center justify-center rounded-full rounded-br-none border-2 border-surface shadow-lg transition-transform duration-(--dur) ease-(--ease-out) [&_svg]:size-5',
        '-rotate-45 [&>*]:rotate-45',
        tone === 'primary' && 'bg-primary text-on-primary',
        tone === 'muted' && 'bg-surface-3 text-2',
        tone === 'danger' && 'bg-danger text-on-primary',
        selected && 'scale-125 ring-4 ring-primary-ring',
      )}
    >
      <Icon.DealerShop aria-hidden />
    </span>
  );
}

function ClusterBubble({ count }: { count: number }) {
  return (
    <span className="flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 border-primary-ring bg-primary text-sm font-bold text-on-primary shadow-lg">
      {count > 99 ? '99+' : count}
    </span>
  );
}

function MeDot() {
  return (
    <span className="relative flex size-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center">
      <span className="absolute inset-0 rounded-full bg-info/30 motion-safe:animate-pulse-dot" />
      <span className="size-3.5 rounded-full border-2 border-surface bg-info shadow-md" />
    </span>
  );
}

interface WantedMarker {
  id: string;
  lat: number;
  lng: number;
  node: ReactNode;
  label: string;
  zIndex: number;
  onClick?: () => void;
}

interface MarkerSlot {
  marker: YMapMarker;
  el: HTMLElement;
}

/**
 * Yandex xaritasi (JS API v3, imperativ): o'z stil (yorug'/qorong'i), shisha boshqaruvlar,
 * HTML markerlar (React portal), grid-klasterlash. Kalit yo'q yoki yuklanmasa — xato holati,
 * ilova ishlayveradi (docs/13 §7.1).
 */
export function MapView({
  apiKey,
  center,
  zoom = 14,
  markers = [],
  selectedId = null,
  onMarkerClick,
  cluster = false,
  fitMarkers = false,
  me = null,
  onLocate,
  onMove,
  interactive = true,
  mapRef,
  labels: labelsOverride,
  className,
  children,
  onUnavailable,
}: MapViewProps) {
  const labels = { ...DEFAULT_LABELS, ...labelsOverride };
  const { resolved: theme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<YMap | null>(null);
  const slots = useRef(new Map<string, MarkerSlot>());
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [currentZoom, setCurrentZoom] = useState(zoom);
  const [portals, setPortals] = useState<{ id: string; el: HTMLElement; node: ReactNode }[]>([]);
  const emitMove = useEffectEvent((s: MapMoveState) => {
    onMove?.(s);
  });
  const emitUnavailable = useEffectEvent(() => {
    onUnavailable?.();
  });
  const [initial] = useState(() => ({ center, zoom }));

  // 1) Skript
  useEffect(() => {
    let alive = true;
    loadYmaps({ apiKey }).then(
      (y) => {
        if (alive) setState({ status: 'ready', y });
      },
      () => {
        if (!alive) return;
        setState({ status: 'error', noKey: !apiKey });
        emitUnavailable();
      },
    );
    return () => {
      alive = false;
    };
  }, [apiKey, attempt]);

  // 2) Xarita
  const y = state.status === 'ready' ? state.y : null;
  useEffect(() => {
    const el = containerRef.current;
    if (!y || !el) return;
    const start = initial;
    const map = new y.YMap(
      el,
      {
        location: { center: [start.center.lng, start.center.lat], zoom: start.zoom },
        behaviors: interactive ? ['drag', 'pinchZoom', 'scrollZoom', 'dblClick'] : [],
        theme,
      },
      [
        new y.YMapDefaultSchemeLayer({ customization: mapCustomization(theme) }),
        new y.YMapDefaultFeaturesLayer({}),
      ],
    );
    let lastZoom = Math.round(start.zoom);
    map.addChild(
      new y.YMapListener({
        layer: 'any',
        onUpdate: ({ location, mapInAction }) => {
          const [lng, lat] = location.center;
          emitMove({ lat, lng, zoom: location.zoom, moving: mapInAction });
          const z = Math.round(location.zoom);
          if (z !== lastZoom) {
            lastZoom = z;
            setCurrentZoom(location.zoom);
          }
        },
      }),
    );
    mapInstance.current = map;
    const current = slots.current;
    return () => {
      current.clear();
      setPortals([]);
      mapInstance.current = null;
      map.destroy();
    };
    // Tema o'zgarsa — qayta yaratiladi (stil sxema qatlamida).
  }, [y, theme, interactive, initial]);

  useImperativeHandle(
    mapRef,
    () => ({
      flyTo: (lat, lng, z) => {
        mapInstance.current?.setLocation({
          center: [lng, lat],
          ...(z === undefined ? {} : { zoom: z }),
          duration: 400,
        });
      },
    }),
    [],
  );

  // Markazni tashqaridan o'zgartirish (masalan GPS topildi).
  const centerKey = `${center.lat.toFixed(6)},${center.lng.toFixed(6)}`;
  const firstCenter = useRef(true);
  useEffect(() => {
    if (firstCenter.current) {
      firstCenter.current = false;
      return;
    }
    mapInstance.current?.setLocation({ center: [center.lng, center.lat], duration: 300 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- centerKey yetarli
  }, [centerKey]);

  // Markerlarni sig'dirish (bir marta, xarita tayyor bo'lganda).
  const fitted = useRef(false);
  useEffect(() => {
    if (!fitMarkers || fitted.current || !y || !mapInstance.current || markers.length === 0) return;
    fitted.current = true;
    if (markers.length === 1 && markers[0]) {
      mapInstance.current.setLocation({ center: [markers[0].lng, markers[0].lat], zoom: 15 });
      return;
    }
    const b = boundsOf(markers);
    if (b) mapInstance.current.setLocation({ bounds: b });
  }, [fitMarkers, y, markers]);

  // 3) Markerlar (klaster + "men") → YMapMarker + portal.
  const items = useMemo(
    () =>
      cluster
        ? clusterPoints(markers, currentZoom)
        : markers.map((point) => ({ type: 'point' as const, point })),
    [cluster, markers, currentZoom],
  );

  const handleClick = useCallback(
    (id: string) => {
      onMarkerClick?.(id);
    },
    [onMarkerClick],
  );

  useEffect(() => {
    const map = mapInstance.current;
    if (!y || !map) return;
    const want: WantedMarker[] = items.map((it) =>
      it.type === 'point'
        ? {
            id: `p:${it.point.id}`,
            lat: it.point.lat,
            lng: it.point.lng,
            label: it.point.label,
            zIndex: it.point.id === selectedId ? 1000 : 100,
            node: <ShopPin tone={it.point.tone} selected={it.point.id === selectedId} />,
            onClick: () => {
              handleClick(it.point.id);
            },
          }
        : {
            id: it.id,
            lat: it.lat,
            lng: it.lng,
            label: labels.cluster(it.points.length),
            zIndex: 200,
            node: <ClusterBubble count={it.points.length} />,
            onClick: () => {
              map.setLocation({
                center: [it.lng, it.lat],
                zoom: Math.min(currentZoom + 2, 18),
                duration: 300,
              });
            },
          },
    );
    if (me) {
      want.push({
        id: 'me',
        lat: me.lat,
        lng: me.lng,
        label: labels.me,
        zIndex: 500,
        node: <MeDot />,
      });
    }
    const keep = new Set(want.map((w) => w.id));
    for (const [id, slot] of slots.current) {
      if (!keep.has(id)) {
        map.removeChild(slot.marker);
        slots.current.delete(id);
      }
    }
    for (const w of want) {
      const existing = slots.current.get(w.id);
      if (existing) {
        existing.marker.update({ coordinates: [w.lng, w.lat], zIndex: w.zIndex });
        continue;
      }
      const el = document.createElement(w.onClick ? 'button' : 'div');
      el.setAttribute('aria-label', w.label);
      el.className = 'barff-map-marker';
      if (w.onClick) {
        el.setAttribute('type', 'button');
        const fn = w.onClick;
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          fn();
        });
      }
      const marker = new y.YMapMarker({ coordinates: [w.lng, w.lat], zIndex: w.zIndex }, el);
      map.addChild(marker);
      slots.current.set(w.id, { marker, el });
    }
    setPortals(
      want.flatMap((w) => {
        const slot = slots.current.get(w.id);
        return slot ? [{ id: w.id, el: slot.el, node: w.node }] : [];
      }),
    );
    // labels — har renderda yangi obyekt; matnlar o'zgarishi kam, kerak emas
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [y, items, selectedId, me?.lat, me?.lng, handleClick, theme, currentZoom]);

  const zoomBy = (d: number) => {
    const m = mapInstance.current;
    if (!m) return;
    m.setLocation({ zoom: m.zoom + d, duration: 200 });
  };

  if (state.status === 'error') {
    return (
      <div
        role="status"
        className={cn(
          'flex min-h-48 flex-col items-center justify-center gap-3 rounded-lg border border-border bg-surface-2 p-6 text-center',
          className,
        )}
      >
        <MapPinOff aria-hidden className="size-8 text-3" />
        <p className="font-semibold">{labels.unavailableTitle}</p>
        <p className="max-w-xs text-sm text-2">
          {state.noKey ? labels.noKeyText : labels.failedText}
        </p>
        {state.noKey ? null : (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setState({ status: 'loading' });
              setAttempt((a) => a + 1);
            }}
          >
            {labels.retry}
          </Button>
        )}
        {children}
      </div>
    );
  }

  return (
    <div className={cn('relative isolate overflow-hidden rounded-lg bg-surface-2', className)}>
      <div ref={containerRef} className="absolute inset-0" />
      {state.status === 'loading' ? <Skeleton className="absolute inset-0 rounded-none" /> : null}
      {children}
      {interactive && state.status === 'ready' ? (
        <div className="absolute right-3 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-2">
          <button
            type="button"
            className={glassButton}
            aria-label={labels.zoomIn}
            onClick={() => {
              zoomBy(1);
            }}
          >
            <Plus aria-hidden />
          </button>
          <button
            type="button"
            className={glassButton}
            aria-label={labels.zoomOut}
            onClick={() => {
              zoomBy(-1);
            }}
          >
            <Minus aria-hidden />
          </button>
        </div>
      ) : null}
      {onLocate && interactive ? (
        <button
          type="button"
          aria-label={labels.locate}
          className={cn(
            glassButton,
            'absolute bottom-3 right-3 z-10 border-primary bg-primary text-on-primary hover:bg-primary-hover',
          )}
          onClick={onLocate}
        >
          <LocateFixed aria-hidden />
        </button>
      ) : null}
      {portals.map((p) => createPortal(p.node, p.el, p.id))}
    </div>
  );
}
