import type { DispatchBoard } from '@barff/shared';
import { MapView, type MapMarkerData, type MapViewLabels } from '@barff/ui';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

const MAPS_KEY: string | undefined = import.meta.env.VITE_YANDEX_MAPS_KEY?.trim()
  ? import.meta.env.VITE_YANDEX_MAPS_KEY
  : undefined;

/** Xarita kaliti yo'q bo'lsa — markaz (BARFF ombori hududi). */
const DEFAULT_CENTER = { lat: 38.2672, lng: 67.8987 };

/**
 * Dispetcher xaritasi: tayyor buyurtmalar (kechikayotgani qizil), kuryerdagilar — xira.
 * Nuqtani bosish — buyurtmani belgilash (va ro'yxatda ko'rsatish).
 */
export function DispatchMap({
  board,
  focusId,
  onPick,
  className,
}: {
  board: DispatchBoard;
  focusId: string | null;
  onPick: (orderId: string) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const labels = useMemo<Partial<MapViewLabels>>(
    () => ({
      zoomIn: t('shops.map.zoomIn'),
      zoomOut: t('shops.map.zoomOut'),
      locate: t('shops.map.locate'),
      unavailableTitle: t('shops.map.unavailableTitle'),
      noKeyText: t('dispatch.map.noKey'),
      failedText: t('shops.map.failedText'),
      retry: t('common.retry'),
      cluster: (n) => t('dispatch.map.cluster', { count: n }),
      me: t('shops.map.me'),
      layers: t('shops.map.layers'),
      scheme: t('shops.map.scheme'),
      satellite: t('shops.map.satellite'),
      hybrid: t('shops.map.hybrid'),
    }),
    [t],
  );
  const markers = useMemo<MapMarkerData[]>(() => {
    const queue = board.queue.map((o) => ({
      id: o.id,
      lat: o.lat,
      lng: o.lng,
      label: `${o.number} · ${o.shopName}`,
      tone: o.late ? ('danger' as const) : ('primary' as const),
    }));
    const onTrip = board.trips.flatMap((tr) =>
      tr.orders
        .filter(
          (o) => o.status === 'ASSIGNED' || o.status === 'ACCEPTED' || o.status === 'ON_THE_WAY',
        )
        .map((o) => ({
          id: o.id,
          lat: o.lat,
          lng: o.lng,
          label: `${o.number} · ${o.shopName}`,
          tone: 'muted' as const,
        })),
    );
    return [...queue, ...onTrip];
  }, [board]);

  const first = markers[0];
  return (
    <MapView
      apiKey={MAPS_KEY}
      center={first ? { lat: first.lat, lng: first.lng } : DEFAULT_CENTER}
      zoom={12}
      markers={markers}
      cluster
      fitMarkers
      selectedId={focusId}
      onMarkerClick={onPick}
      labels={labels}
      className={className}
    />
  );
}
