import type { MapViewLabels } from '@barff/ui';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

export const MAPS_KEY: string | undefined = import.meta.env.VITE_YANDEX_MAPS_KEY?.trim()
  ? import.meta.env.VITE_YANDEX_MAPS_KEY
  : undefined;

/** Xarita kaliti yo'q yoki kuryer yo'q — markaz. */
export const DEFAULT_CENTER = { lat: 41.3111, lng: 69.2797 };

export function useMapLabels(): MapViewLabels {
  const { t } = useTranslation();
  return useMemo(
    () => ({
      zoomIn: t('shops.map.zoomIn'),
      zoomOut: t('shops.map.zoomOut'),
      locate: t('shops.map.locate'),
      unavailableTitle: t('shops.map.unavailableTitle'),
      noKeyText: t('tracking.map.noKey'),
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
}
