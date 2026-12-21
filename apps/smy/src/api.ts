import type { AuthSession } from '@barff/core';
import {
  appAboutSchema,
  subscriptionPaymentListSchema,
  vendorHealthSchema,
  vendorSubscriptionSchema,
  resetKeyCreatedSchema,
  vendorRegionSchema,
  vendorSetupControlsSchema,
  vendorUsageSchema,
  type ExtendSubscriptionInput,
  type RegionSettings,
  type SetupControls,
  type UpdateSubscriptionInput,
  type UpdateAppAbout,
} from '@barff/shared';
import { vendorSystemSchema } from '@barff/shared/vendor-system';
import { queryOptions } from '@tanstack/react-query';

/** SMY Control so'rovlari (docs/09 §6). O'zgarishdan keyin `['vendor']` yangilanadi. */
export const VENDOR_KEY = ['vendor'] as const;

export const vendorSubscriptionQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...VENDOR_KEY, 'subscription'],
    queryFn: ({ signal }) =>
      session.request('/vendor/subscription', vendorSubscriptionSchema, { signal }),
  });

export const vendorPaymentsQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...VENDOR_KEY, 'payments'],
    queryFn: ({ signal }) =>
      session.request('/vendor/payments', subscriptionPaymentListSchema, { signal }),
  });

export const vendorUsageQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...VENDOR_KEY, 'usage'],
    queryFn: ({ signal }) => session.request('/vendor/usage', vendorUsageSchema, { signal }),
  });

export const vendorHealthQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...VENDOR_KEY, 'health'],
    queryFn: ({ signal }) => session.request('/vendor/health', vendorHealthSchema, { signal }),
    refetchInterval: 60_000,
  });

/** B99: hosting resurslari (disk, RAM, protsessor) — 30 s da yangilanadi. */
export const vendorSystemQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...VENDOR_KEY, 'system'],
    queryFn: ({ signal }) => session.request('/vendor/system', vendorSystemSchema, { signal }),
    refetchInterval: 30_000,
  });

/** B99: javob vaqti tarixi (telefon → server), sessiya davomida xotirada. */
const PINGS: number[] = [];
export const pingHistory = (): readonly number[] => PINGS;

/** Tizim pulsi: salomatlik + so'rov qancha vaqt olgani (haqiqiy o'lchov), 15 s da. */
export const vendorPulseQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...VENDOR_KEY, 'pulse'],
    queryFn: async ({ signal }) => {
      const t0 = performance.now();
      const health = await session.request('/vendor/health', vendorHealthSchema, { signal });
      const pingMs = Math.max(1, Math.round(performance.now() - t0));
      PINGS.push(pingMs);
      if (PINGS.length > 24) PINGS.shift();
      return { health, pingMs, at: Date.now() };
    },
    refetchInterval: 15_000,
  });

export function extendSubscription(session: AuthSession, body: ExtendSubscriptionInput) {
  return session.request('/vendor/subscription/extend', vendorSubscriptionSchema, {
    method: 'POST',
    body,
  });
}

export function updateSubscription(session: AuthSession, body: UpdateSubscriptionInput) {
  return session.request('/vendor/subscription', vendorSubscriptionSchema, {
    method: 'PATCH',
    body,
  });
}

export function lockSubscription(session: AuthSession, reason: string) {
  return session.request('/vendor/subscription/lock', vendorSubscriptionSchema, {
    method: 'POST',
    body: { reason },
  });
}

export function unlockSubscription(session: AuthSession, reason: string) {
  return session.request('/vendor/subscription/unlock', vendorSubscriptionSchema, {
    method: 'POST',
    body: { reason },
  });
}

/** B50: "Ilova haqida" matni (faqat VENDOR). */
export function saveAppAbout(
  session: AuthSession,
  body: { title: UpdateAppAbout['title']; text: UpdateAppAbout['text']; telegram: string | null },
) {
  return session.request('/vendor/about', appAboutSchema, { method: 'PUT', body });
}

/** B64: admin ilovasidagi "Obuna" tugmasini yashirish/ko'rsatish (obuna o'zgarmaydi). */
export function setSubscriptionNav(session: AuthSession, hidden: boolean) {
  return session.request('/vendor/subscription/nav', vendorSubscriptionSchema, {
    method: 'PUT',
    body: { hidden },
  });
}

/** B95: davlat/domen/xarita cheklovi (SMY Control'ning o'ziga ta'sir qilmaydi). */
export const vendorRegionQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...VENDOR_KEY, 'region'],
    queryFn: ({ signal }) => session.request('/vendor/region', vendorRegionSchema, { signal }),
  });

export function saveVendorRegion(session: AuthSession, body: RegionSettings) {
  return session.request('/vendor/region', vendorRegionSchema, { method: 'PUT', body });
}

/** B97: admin ilovasidagi tozalash menyulari va "noldan boshlash" USB kaliti. */
export const vendorSetupControlsQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...VENDOR_KEY, 'setup-controls'],
    queryFn: ({ signal }) =>
      session.request('/vendor/setup-controls', vendorSetupControlsSchema, { signal }),
  });

export function saveSetupControls(session: AuthSession, body: SetupControls) {
  return session.request('/vendor/setup-controls', vendorSetupControlsSchema, {
    method: 'PUT',
    body,
  });
}

export function createResetKey(session: AuthSession) {
  return session.request('/vendor/setup-controls/key', resetKeyCreatedSchema, {
    method: 'POST',
  });
}
