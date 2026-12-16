import type { AuthSession } from '@barff/core';
import {
  activityFeedSchema,
  activityRankingSchema,
  activitySummarySchema,
  activityUserDaySchema,
  adminShopDetailSchema,
  adminShopListSchema,
  agentBoardSchema,
  dashboardSchema,
  mapOrdersSchema,
  reportViewSchema,
  shopMapSchema,
  shopRequestListSchema,
  warehouseCourierListSchema,
  type ActivityGroup,
  type AdminShopPatch,
  type BoardReport,
  type MapFilter,
  type RankingPeriod,
} from '@barff/shared';
import { queryOptions } from '@tanstack/react-query';
import type { Period } from '../finance/api';

/** Admin boshqaruv (B18): bosh sahifa, faoliyat, xarita, hisobotlar, magazinlar, audit. */
export const BOARD_KEY = ['admin', 'board'] as const;

const range = (p: Period) => `from=${p.from}&to=${p.to}`;
const qs = (o: Record<string, string | number | undefined | null>) => {
  const parts = Object.entries(o).flatMap(([k, v]) =>
    v === undefined || v === null || v === '' ? [] : [`${k}=${encodeURIComponent(String(v))}`],
  );
  return parts.length ? `?${parts.join('&')}` : '';
};

export const dashboardQuery = (session: AuthSession, days: 7 | 30) =>
  queryOptions({
    queryKey: [...BOARD_KEY, 'dashboard', days],
    queryFn: ({ signal }) =>
      session.request(`/admin/dashboard?days=${String(days)}`, dashboardSchema, { signal }),
    refetchInterval: 60_000,
    placeholderData: (prev) => prev,
  });

export const activitySummaryQuery = (session: AuthSession, p: Period, group?: ActivityGroup) =>
  queryOptions({
    queryKey: [...BOARD_KEY, 'activity', p.from, p.to, group ?? 'all'],
    queryFn: ({ signal }) =>
      session.request(
        `/admin/activity/summary?${range(p)}${group ? `&group=${group}` : ''}`,
        activitySummarySchema,
        { signal },
      ),
    placeholderData: (prev) => prev,
  });

export const userDayQuery = (session: AuthSession, id: string, date: string) =>
  queryOptions({
    queryKey: [...BOARD_KEY, 'activity-user', id, date],
    queryFn: ({ signal }) =>
      session.request(
        `/admin/activity/users/${encodeURIComponent(id)}?date=${date}`,
        activityUserDaySchema,
        { signal },
      ),
    placeholderData: (prev) => prev,
  });

export const feedQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...BOARD_KEY, 'feed'],
    queryFn: ({ signal }) =>
      session.request('/admin/activity/feed?limit=40', activityFeedSchema, { signal }),
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

export const rankingQuery = (session: AuthSession, period: RankingPeriod) =>
  queryOptions({
    queryKey: [...BOARD_KEY, 'ranking', period],
    queryFn: ({ signal }) =>
      session.request(`/admin/activity/ranking?period=${period}`, activityRankingSchema, {
        signal,
      }),
    placeholderData: (prev) => prev,
  });

export const activityExportPath = (p: Period, format: 'pdf' | 'xlsx') =>
  `/admin/activity/export?${range(p)}&format=${format}`;

export const shopMapQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...BOARD_KEY, 'map'],
    queryFn: ({ signal }) => session.request('/admin/shops/map', shopMapSchema, { signal }),
    staleTime: 60_000,
  });

export const mapExportPath = (f: MapFilter) =>
  `/admin/shops/map/export${qs({
    q: f.q,
    region: f.region,
    district: f.district,
    tone: f.tone,
    priceListId: typeof f.priceListId === 'number' ? f.priceListId : undefined,
    agentId: f.agentId,
    debt: f.debt === 'any' ? undefined : f.debt,
    activity: f.activity === 'any' ? undefined : f.activity,
    minVolume: typeof f.minVolume === 'number' ? f.minVolume : undefined,
  })}`;

export const mapOrdersQuery = (session: AuthSession, enabled: boolean) =>
  queryOptions({
    queryKey: [...BOARD_KEY, 'map-orders'],
    queryFn: ({ signal }) => session.request('/admin/map/orders', mapOrdersSchema, { signal }),
    enabled,
    refetchInterval: 30_000,
  });

export const reportQuery = (session: AuthSession, kind: BoardReport, p: Period) =>
  queryOptions({
    queryKey: [...BOARD_KEY, 'report', kind, p.from, p.to],
    queryFn: ({ signal }) =>
      session.request(`/admin/reports/${kind}?${range(p)}`, reportViewSchema, { signal }),
    placeholderData: (prev) => prev,
  });

export const reportFilePath = (kind: BoardReport, p: Period, format: 'pdf' | 'xlsx') =>
  `/admin/reports/${kind}?${range(p)}&format=${format}`;

export interface ShopListFilter {
  q: string;
  status: '' | 'ACTIVE' | 'BLOCKED';
  page: number;
}

export const shopsQuery = (session: AuthSession, f: ShopListFilter) =>
  queryOptions({
    queryKey: [...BOARD_KEY, 'shops', f.q, f.status, f.page],
    queryFn: ({ signal }) =>
      session.request(
        `/admin/shops${qs({ q: f.q.trim(), status: f.status, page: f.page })}`,
        adminShopListSchema,
        { signal },
      ),
    placeholderData: (prev) => prev,
  });

export const shopDetailQuery = (session: AuthSession, id: string) =>
  queryOptions({
    queryKey: [...BOARD_KEY, 'shop', id],
    queryFn: ({ signal }) =>
      session.request(`/admin/shops/${encodeURIComponent(id)}`, adminShopDetailSchema, {
        signal,
      }),
  });

export const patchShop = (session: AuthSession, id: string, body: AdminShopPatch) =>
  session.request(`/admin/shops/${encodeURIComponent(id)}`, adminShopDetailSchema, {
    method: 'PATCH',
    body,
  });

/** B67: magazinni o'chirish (faol buyurtma va qarz bo'lmasa). */
export const deleteShop = (session: AuthSession, id: string) =>
  session.request(`/admin/shops/${encodeURIComponent(id)}`, null, { method: 'DELETE' });

export const requestsQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...BOARD_KEY, 'requests'],
    queryFn: ({ signal }) =>
      session.request('/admin/shops/requests', shopRequestListSchema, { signal }),
  });

export const decideRequest = (
  session: AuthSession,
  id: string,
  decision: 'APPROVE' | 'REJECT',
  comment?: string,
) =>
  session.request(`/admin/shops/requests/${encodeURIComponent(id)}`, null, {
    method: 'POST',
    body: { decision, ...(comment ? { comment } : {}) },
  });

export const agentsQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...BOARD_KEY, 'agents'],
    queryFn: ({ signal }) => session.request('/admin/agents', agentBoardSchema, { signal }),
  });

export const couriersQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...BOARD_KEY, 'couriers'],
    queryFn: ({ signal }) =>
      session.request('/admin/couriers', warehouseCourierListSchema, { signal }),
    refetchInterval: 30_000,
  });

export interface AuditFilter {
  q: string;
  entity: string;
}
