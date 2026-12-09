import type { AuthSession } from '@barff/core';
import {
  courierCashSchema,
  courierFileSchema,
  courierHistorySchema,
  courierTaskDetailSchema,
  courierTasksSchema,
  type DeliveredLine,
  type FailReason,
  type OrderStatus,
} from '@barff/shared';
import type { NavProvider } from '@barff/ui';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

/** Joylashuv (o'tishga va /courier/location ga). */
export interface CourierGeo {
  lat: number;
  lng: number;
  accuracyM?: number;
}

/** Kuryer topshiriqlari (B14): har 15 s yangilanadi (polling, docs/01). */
export const KURYER_KEY = ['kuryer'] as const;
export const TASKS_POLL_MS = 15_000;

export const tasksQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...KURYER_KEY, 'tasks'],
    queryFn: ({ signal }) => session.request('/courier/orders', courierTasksSchema, { signal }),
    refetchInterval: TASKS_POLL_MS,
    refetchIntervalInBackground: false,
  });

export const taskQuery = (session: AuthSession, id: string) =>
  queryOptions({
    queryKey: [...KURYER_KEY, 'task', id],
    queryFn: ({ signal }) =>
      session.request(`/courier/orders/${encodeURIComponent(id)}`, courierTaskDetailSchema, {
        signal,
      }),
    refetchInterval: TASKS_POLL_MS,
    refetchIntervalInBackground: false,
  });

export const cashQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...KURYER_KEY, 'cash'],
    queryFn: ({ signal }) => session.request('/courier/cash', courierCashSchema, { signal }),
  });

export const historyQuery = (session: AuthSession) =>
  infiniteQueryOptions({
    queryKey: [...KURYER_KEY, 'history'],
    initialPageParam: 1,
    queryFn: ({ signal, pageParam }) =>
      session.request(`/courier/history?page=${String(pageParam)}`, courierHistorySchema, {
        signal,
      }),
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });

export interface CourierTransitionBody {
  to: OrderStatus;
  note?: string;
  geo?: CourierGeo;
  cashCollected?: number;
  proofPhotoKey?: string;
  signatureKey?: string;
  receivedBy?: string;
  delivered?: DeliveredLine[];
  failReason?: FailReason;
}

export function transition(
  session: AuthSession,
  id: string,
  body: CourierTransitionBody,
  version: number,
) {
  return session.request(`/orders/${encodeURIComponent(id)}/transition`, null, {
    method: 'POST',
    body,
    headers: { 'if-match': String(version) },
  });
}

/** «Ishdaman» birinchi marta — `consent: true` (joylashuv kuzatuviga rozilik, docs/11 §9). */
export function setStatus(session: AuthSession, status: 'FREE' | 'OFF', consent = false) {
  return session.request('/courier/status', z.object({ status: z.enum(['FREE', 'BUSY', 'OFF']) }), {
    method: 'PATCH',
    body: consent ? { status, consent: true } : { status },
  });
}

export function uploadProofPhoto(session: AuthSession, photo: Blob) {
  return session.request('/courier/proof-photos', courierFileSchema, {
    method: 'POST',
    rawBody: photo,
  });
}

export function uploadSignature(session: AuthSession, png: Blob) {
  return session.request('/courier/signatures', courierFileSchema, {
    method: 'POST',
    rawBody: png,
  });
}

/** Telefon nuqtasi (B15): «Ishdaman» da ~10 s / 30 m. */
export interface PhonePoint extends CourierGeo {
  speedKmh?: number;
  course?: number;
  t?: number;
}

export function sendLocation(session: AuthSession, point: PhonePoint) {
  return session.request(
    '/courier/location',
    z.object({ saved: z.boolean(), reason: z.string().optional() }),
    { method: 'POST', body: point },
  );
}

/** `data:image/png;base64,...` → Blob (imzo). */
export function dataUrlToBlob(dataUrl: string): Blob {
  const [head = '', b64 = ''] = dataUrl.split(',');
  const type = /data:([^;]+)/.exec(head)?.[1] ?? 'image/png';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/* ------------------------------------------------------------------ qurilma sozlamalari */

const NAV_KEY = 'barff-kuryer-nav';
const SOUND_KEY = 'barff-kuryer-sound';
export const NAV_PROVIDERS: readonly NavProvider[] = ['navigator', 'yandex-maps', 'google'];

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // saqlanmaydi — joriy sessiyada ishlaydi
  }
}

export function navProvider(): NavProvider {
  const v = read(NAV_KEY);
  return NAV_PROVIDERS.find((p) => p === v) ?? 'navigator';
}

export function setNavProvider(p: NavProvider): void {
  write(NAV_KEY, p);
}

export function soundEnabled(): boolean {
  return read(SOUND_KEY) !== 'off';
}

export function setSoundEnabled(on: boolean): void {
  write(SOUND_KEY, on ? 'on' : 'off');
}

/* ------------------------------------------------------------------ joylashuv */

/** Bir martalik joylashuv (o'tishga qo'shiladi). Ruxsat bo'lmasa — undefined, kutish ≤ 4 s. */
export function currentGeo(timeoutMs = 4000): Promise<CourierGeo | undefined> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return Promise.resolve(undefined);
  }
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      resolve(undefined);
    }, timeoutMs);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        window.clearTimeout(timer);
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
        });
      },
      () => {
        window.clearTimeout(timer);
        resolve(undefined);
      },
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: timeoutMs },
    );
  });
}
