import type { AuthSession } from '@barff/core';
import { trackingLiveSchema, trackingReportSchema, trailSchema } from '@barff/shared';
import { queryOptions } from '@tanstack/react-query';

/** Jonli kuzatuv (B15): har 5 s (docs/11 §4). */
export const TRACKING_KEY = ['admin', 'tracking'] as const;
export const LIVE_POLL_MS = 5_000;

export const liveQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...TRACKING_KEY, 'live'],
    queryFn: ({ signal }) =>
      session.request('/admin/tracking/live', trackingLiveSchema, { signal }),
    refetchInterval: LIVE_POLL_MS,
    refetchIntervalInBackground: false,
    placeholderData: (prev) => prev,
  });

export const trailQuery = (session: AuthSession, courierId: string, date: string, live = false) =>
  queryOptions({
    queryKey: [...TRACKING_KEY, 'trail', courierId, date],
    queryFn: ({ signal }) =>
      session.request(
        `/admin/tracking/${encodeURIComponent(courierId)}/trail?date=${date}`,
        trailSchema,
        { signal },
      ),
    enabled: courierId !== '',
    refetchInterval: live ? 30_000 : false,
  });

export const reportQuery = (session: AuthSession, from: string, to: string) =>
  queryOptions({
    queryKey: [...TRACKING_KEY, 'report', from, to],
    queryFn: ({ signal }) =>
      session.request(`/admin/tracking/report?from=${from}&to=${to}`, trackingReportSchema, {
        signal,
      }),
    enabled: from <= to,
  });
