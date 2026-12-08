import type { AuthSession } from '@barff/core';
import {
  subscriptionPaymentListSchema,
  vendorHealthSchema,
  vendorSubscriptionSchema,
  vendorUsageSchema,
  type ExtendSubscriptionInput,
  type UpdateSubscriptionInput,
} from '@barff/shared';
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
