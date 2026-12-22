import type { AddressPickerLabels, MapViewLabels } from '@barff/ui';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/** Xarita va AddressPicker matnlari — joriy tilda. */
export function useMapLabels(): { map: MapViewLabels; picker: AddressPickerLabels } {
  const { t } = useTranslation();
  return useMemo(() => {
    const map: MapViewLabels = {
      zoomIn: t('shops.map.zoomIn'),
      zoomOut: t('shops.map.zoomOut'),
      locate: t('shops.map.locate'),
      unavailableTitle: t('shops.map.unavailableTitle'),
      noKeyText: t('shops.map.noKeyText'),
      failedText: t('shops.map.failedText'),
      retry: t('common.retry'),
      cluster: (n) => t('shops.map.cluster', { count: n }),
      me: t('shops.map.me'),
      layers: t('shops.map.layers'),
      scheme: t('shops.map.scheme'),
      satellite: t('shops.map.satellite'),
      hybrid: t('shops.map.hybrid'),
    };
    const picker: AddressPickerLabels = {
      search: t('shops.picker.search'),
      searchHint: t('shops.picker.searchHint'),
      locate: t('shops.map.locate'),
      gpsLow: (m) => t('shops.picker.gpsLow', { meters: m }),
      gpsDenied: t('shops.picker.gpsDenied'),
      gpsUnavailable: t('shops.picker.gpsUnavailable'),
      gpsRetry: t('shops.picker.gpsRetry'),
      locating: t('shops.picker.locating'),
      resolving: t('shops.picker.resolving'),
      exact: t('shops.picker.exact'),
      approximate: t('shops.picker.approximate'),
      houseMissing: t('shops.picker.houseMissing'),
      houseLabel: t('shops.picker.houseLabel'),
      addressLabel: t('shops.picker.addressLabel'),
      manualMode: t('shops.picker.manualMode'),
      confirm: t('shops.picker.confirm'),
      pickHere: t('shops.picker.pickHere'),
      noResults: t('shops.picker.noResults'),
      expand: t('shops.picker.expand'),
      close: t('shops.picker.close'),
      map,
    };
    return { map, picker };
  }, [t]);
}
