import { useAuth } from '@barff/core';
import {
  ACTIVITY_MONEY_METRICS,
  BOARD_EDIT_ROLES,
  formatMoney,
  type ActivityMetricKey,
  type MapShopTone,
} from '@barff/shared';
import { juiceDotClass, type JuiceTone, type MapViewLabels, type MarkerTone } from '@barff/ui';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/** Magazin holati → marker rangi (docs/10 §B jadvali). */
export const SHOP_TONE: Record<MapShopTone, MarkerTone> = {
  ok: 'success',
  debt: 'warning',
  overdue: 'danger',
  blocked: 'muted',
  new: 'info',
};

/** Xuddi shu rang — matn/nuqta uchun (Tailwind token sinflari). */
export const SHOP_TONE_DOT: Record<MapShopTone, string> = {
  ok: 'bg-success',
  debt: 'bg-warning',
  overdue: 'bg-danger',
  blocked: 'bg-surface-3',
  new: 'bg-info',
};

export function isShopTone(v: string): v is MapShopTone {
  return v === 'ok' || v === 'debt' || v === 'overdue' || v === 'blocked' || v === 'new';
}

/** Ta'm nuqtasi rangi (noma'lum ta'm — asosiy rang). */
export function flavorDot(flavor: string): string {
  return flavor in juiceDotClass ? juiceDotClass[flavor as JuiceTone] : 'bg-primary';
}

const tf = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Tashkent',
  hour: '2-digit',
  minute: '2-digit',
});
export const fmtTime = (iso: string) => tf.format(new Date(iso));

export const MAPS_KEY: string | undefined = import.meta.env.VITE_YANDEX_MAPS_KEY?.trim()
  ? import.meta.env.VITE_YANDEX_MAPS_KEY
  : undefined;

/** Xarita kaliti yo'q yoki nuqta yo'q bo'lsa — markaz. */
export const DEFAULT_CENTER = { lat: 38.2672, lng: 67.8987 };

/** Xarita yozuvlari (ekran o'quvchi va xato holati). */
export function useMapLabels(): Partial<MapViewLabels> {
  const { t } = useTranslation();
  return useMemo(
    () => ({
      zoomIn: t('shops.map.zoomIn'),
      zoomOut: t('shops.map.zoomOut'),
      locate: t('shops.map.locate'),
      unavailableTitle: t('shops.map.unavailableTitle'),
      noKeyText: t('dispatch.map.noKey'),
      failedText: t('shops.map.failedText'),
      retry: t('common.retry'),
      cluster: (n: number) => t('board.map.cluster', { count: n }),
      me: t('shops.map.me'),
      layers: t('shops.map.layers'),
      scheme: t('shops.map.scheme'),
      satellite: t('shops.map.satellite'),
      hybrid: t('shops.map.hybrid'),
    }),
    [t],
  );
}

/** Lenta / vaqt chizig'i yozuvi nomi: `STATUS:X` → holat o'tishi, aks holda jurnal harakati. */
export function useEventLabel(): (action: string) => string {
  const { t } = useTranslation();
  return (action) =>
    action.startsWith('STATUS:')
      ? t(`adminOrders.action.${action.slice(7)}`, { defaultValue: action.slice(7) })
      : t(`board.action.${action}`, { defaultValue: action });
}

/** Lenta filtri uchun harakatlar. */
export const FEED_ACTIONS = [
  'ORDER_CREATED',
  'SHOP_CREATED',
  'PAYMENT_RECEIVED',
  'STATUS:CONFIRMED',
  'STATUS:READY',
  'STATUS:DELIVERED',
  'STATUS:FAILED',
] as const;

/** Ko'rsatkich qiymati (pul / km / daqiqa / son). */
export function useMetricText(): (k: ActivityMetricKey, v: number | undefined) => string {
  const { t } = useTranslation();
  return (k, v) => {
    if (v === undefined) return '—';
    if (ACTIVITY_MONEY_METRICS.includes(k)) return formatMoney(v);
    if (k === 'distanceKm') return t('board.km', { value: v.toFixed(1) });
    if (k === 'avgPickMin' || k === 'avgDeliveryMin')
      return t('board.min', { count: Math.round(v) });
    return String(v);
  };
}

/** Tahrir faqat admin/menejerga; direktor va buxgalter — faqat ko'rish (server ham tekshiradi). */
export function useBoardEdit(): boolean {
  const { user } = useAuth();
  return user ? BOARD_EDIT_ROLES.some((r) => r === user.role) : false;
}
