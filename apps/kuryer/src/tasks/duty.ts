import { errorMessage, isApiError, useSession } from '@barff/core';
import { distanceMeters, PHONE_SEND_M, PHONE_SEND_MS } from '@barff/shared';
import { toast } from '@barff/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { KURYER_KEY, sendLocation, setStatus, type PhonePoint } from './api';

/**
 * «Ishdaman» va telefon GPS (B15, docs/11 §3, §9). Joylashuv faqat «Ishdaman» yoqilganda
 * yuboriladi; «Dam» da — hech narsa. Buyurtmani ko'rish va bildirishnoma ikkala holatda ishlaydi,
 * faqat qabul qilish uchun «Ishdaman» shart (SAVOLLAR #97).
 */

export type GpsState = 'off' | 'searching' | 'ok' | 'denied' | 'unsupported';

let gps: GpsState = 'off';
const listeners = new Set<() => void>();

function setGps(next: GpsState): void {
  if (gps === next) return;
  gps = next;
  for (const l of listeners) l();
}

export function useGpsState(): GpsState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => gps,
    () => gps,
  );
}

/** Turib qolganda ham signal borligini bildirish uchun — daqiqasiga kamida bir nuqta. */
export const HEARTBEAT_MS = 60_000;

/** Yangi nuqtani yuborish kerakmi: ≥ 10 s va (≥ 30 m siljish yoki ≥ 60 s). */
export function shouldSend(
  prev: { at: number; lat: number; lng: number } | null,
  next: { at: number; lat: number; lng: number },
): boolean {
  if (!prev) return true;
  const dt = next.at - prev.at;
  if (dt < PHONE_SEND_MS) return false;
  return distanceMeters(prev, next) >= PHONE_SEND_M || dt >= HEARTBEAT_MS;
}

export function pointOf(pos: GeolocationPosition): PhonePoint {
  const { latitude, longitude, accuracy, speed, heading } = pos.coords;
  const point: PhonePoint = {
    lat: latitude,
    lng: longitude,
    accuracyM: Math.min(Math.max(accuracy, 0), 100_000),
    t: Math.round(pos.timestamp || Date.now()),
  };
  if (speed !== null && Number.isFinite(speed) && speed >= 0) {
    point.speedKmh = Math.min(Math.round(speed * 3.6 * 10) / 10, 400);
  }
  if (heading !== null && Number.isFinite(heading) && heading >= 0) {
    point.course = Math.round(heading) % 360;
  }
  return point;
}

/** «Ishdaman» da joylashuvni kuzatish va yuborish; yo'lda bo'lsa ekran o'chmaydi (Wake Lock). */
export function useLocationReporter(onDuty: boolean, onTheWay: boolean): void {
  const session = useSession();
  const qc = useQueryClient();
  const last = useRef<{ at: number; lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (!onDuty) {
      setGps('off');
      return;
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGps('unsupported');
      return;
    }
    setGps('searching');
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setGps('ok');
        const point = pointOf(pos);
        const next = { at: Date.now(), lat: point.lat, lng: point.lng };
        if (!shouldSend(last.current, next)) return;
        last.current = next;
        sendLocation(session, point).catch((e: unknown) => {
          // Server «Dam» deb biladi — holatni yangilaymiz (boshqa qurilmadan o'zgargan).
          if (isApiError(e, 'COURIER_OFF_DUTY'))
            void qc.invalidateQueries({ queryKey: KURYER_KEY });
        });
      },
      (err) => {
        setGps(err.code === err.PERMISSION_DENIED ? 'denied' : 'searching');
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 30_000 },
    );
    return () => {
      navigator.geolocation.clearWatch(id);
    };
  }, [onDuty, session, qc]);

  useEffect(() => {
    if (!onTheWay || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let alive = true;
    let lock: WakeLockSentinel | null = null;
    const request = () => {
      navigator.wakeLock
        .request('screen')
        .then((l) => {
          if (alive) lock = l;
          else void l.release();
        })
        .catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') request();
    };
    request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, [onTheWay]);
}

/** Holatni o'zgartirish. Rozilik kerak bo'lsa — `TRACKING_CONSENT_REQUIRED` (dialog ochiladi). */
export function useDutyMutation(opts: { onConsentRequired?: () => void } = {}) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { status: 'FREE' | 'OFF'; consent?: boolean }) =>
      setStatus(session, v.status, v.consent === true),
    onSuccess: (_r, v) => {
      void qc.invalidateQueries({ queryKey: KURYER_KEY });
      toast.success(v.status === 'OFF' ? t('courier.status.nowOff') : t('courier.status.nowOn'));
    },
    onError: (e) => {
      if (isApiError(e, 'TRACKING_CONSENT_REQUIRED')) {
        opts.onConsentRequired?.();
        return;
      }
      toast.error(errorMessage(t, e));
    },
  });
}
