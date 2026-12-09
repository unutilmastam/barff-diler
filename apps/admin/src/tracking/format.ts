import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/** Matnli formatlar (hook — tarjima kalitlari tur bilan tekshiriladi). */
export function useTrackingFormat() {
  const { t } = useTranslation();
  return useMemo(
    () => ({
      /** "hozir" / "N daq oldin" / "N soat oldin". */
      ago: (iso: string, now: number): string => {
        const sec = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
        if (sec < 60) return t('tracking.ago.now');
        const min = Math.round(sec / 60);
        if (min < 60) return t('tracking.ago.min', { count: min });
        return t('tracking.ago.hour', { count: Math.floor(min / 60) });
      },
      duration: (sec: number): string => {
        const total = Math.round(sec / 60);
        const h = Math.floor(total / 60);
        const m = total % 60;
        return h > 0 ? t('tracking.duration.hm', { h, m }) : t('tracking.duration.m', { m });
      },
      km: (km: number): string =>
        t('tracking.km', { km: km.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) }),
    }),
    [t],
  );
}

export function clockText(ms: number): string {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Asia/Tashkent',
    hour: '2-digit',
    minute: '2-digit',
  }).format(ms);
}

export type TrailPoint = readonly [number, number, number, number | null];

/** Tarix pleyeri: `ms` vaqtdagi joy (ikki nuqta orasida chiziqli), yo'nalish va tezlik. */
export function positionAt(
  points: readonly TrailPoint[],
  ms: number,
): { lat: number; lng: number; course: number | null; kmh: number | null } | null {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  if (ms <= first[2]) return { lat: first[0], lng: first[1], course: null, kmh: first[3] };
  if (ms >= last[2]) return { lat: last[0], lng: last[1], course: null, kmh: last[3] };
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    const m = points[mid];
    if (m !== undefined && m[2] <= ms) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  if (a === undefined || b === undefined) return null;
  const k = b[2] === a[2] ? 0 : (ms - a[2]) / (b[2] - a[2]);
  const dy = b[0] - a[0];
  const dx = (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180);
  const moved = Math.abs(dx) + Math.abs(dy) > 1e-6;
  return {
    lat: a[0] + dy * k,
    lng: a[1] + (b[1] - a[1]) * k,
    course: moved ? Math.round(((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360) : null,
    kmh: b[3],
  };
}
