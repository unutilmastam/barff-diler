import { isApiError, type AuthSession } from '@barff/core';
import {
  adminOrderDetailSchema,
  adminOrderListSchema,
  catalogListSchema,
  orderDetailSchema,
  stockShortageSchema,
  type AdminOrdersQuery,
  type OrderForceStatus,
  type OrderStatus,
  type OrderUpdate,
  type StockShortage,
} from '@barff/shared';
import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

/** Admin buyurtmalar (B11): ro'yxat har 10 s yangilanadi (polling, docs/01). */
export const ORDERS_KEY = ['admin', 'orders'] as const;
export const ORDERS_POLL_MS = 10_000;

export interface OrdersFilter {
  date: 'all' | 'today' | 'tomorrow';
  status: OrderStatus | '';
  agentId: string;
  courierId: string;
  paymentMethod: string;
  q: string;
  finished: boolean;
}

export const EMPTY_FILTER: OrdersFilter = {
  date: 'all',
  status: '',
  agentId: '',
  courierId: '',
  paymentMethod: '',
  q: '',
  finished: false,
};

/** Toshkent bo'yicha bugun/ertaga (`YYYY-MM-DD`). */
export function tashkentDay(offsetDays = 0, now = new Date()): string {
  const d = new Date(now.getTime() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(d);
}

export function ordersPath(f: OrdersFilter): string {
  const p = new URLSearchParams();
  const q: AdminOrdersQuery = { view: f.finished ? 'all' : 'active', limit: 300 };
  p.set('view', q.view ?? 'active');
  p.set('limit', String(q.limit));
  if (f.date !== 'all') {
    const day = tashkentDay(f.date === 'today' ? 0 : 1);
    p.set('dateFrom', day);
    p.set('dateTo', day);
  }
  if (f.status) p.set('status', f.status);
  if (f.agentId) p.set('agentId', f.agentId);
  if (f.courierId) p.set('courierId', f.courierId);
  if (f.paymentMethod) p.set('paymentMethod', f.paymentMethod);
  if (f.q.trim()) p.set('q', f.q.trim());
  return `/admin/orders?${p.toString()}`;
}

export const adminOrdersQuery = (session: AuthSession, f: OrdersFilter) =>
  queryOptions({
    queryKey: [...ORDERS_KEY, 'list', f],
    queryFn: ({ signal }) => session.request(ordersPath(f), adminOrderListSchema, { signal }),
    refetchInterval: ORDERS_POLL_MS,
    refetchIntervalInBackground: false,
    placeholderData: (prev) => prev,
  });

export const adminOrderQuery = (session: AuthSession, id: string) =>
  queryOptions({
    queryKey: [...ORDERS_KEY, 'one', id],
    queryFn: ({ signal }) =>
      session.request(`/admin/orders/${encodeURIComponent(id)}`, adminOrderDetailSchema, {
        signal,
      }),
    refetchInterval: ORDERS_POLL_MS,
    refetchIntervalInBackground: false,
  });

/** Tahrir uchun katalog — magazin narx turida. */
export const shopCatalogQuery = (session: AuthSession, shopId: string) =>
  queryOptions({
    queryKey: [...ORDERS_KEY, 'catalog', shopId],
    queryFn: ({ signal }) =>
      session.request(`/products?shopId=${encodeURIComponent(shopId)}`, catalogListSchema, {
        signal,
      }),
    staleTime: 60_000,
  });

/* ------------------------------------------------------------------ amallar */

export function transition(
  session: AuthSession,
  id: string,
  body: { to: OrderStatus; note?: string; allowShortage?: boolean },
  version: number,
) {
  return session.request(`/orders/${encodeURIComponent(id)}/transition`, orderDetailSchema, {
    method: 'POST',
    body,
    headers: { 'if-match': String(version) },
  });
}

export function patchOrder(session: AuthSession, id: string, body: OrderUpdate) {
  return session.request(`/orders/${encodeURIComponent(id)}`, orderDetailSchema, {
    method: 'PATCH',
    body,
  });
}

export function forceStatus(session: AuthSession, id: string, body: OrderForceStatus) {
  return session.request(`/orders/${encodeURIComponent(id)}/force-status`, orderDetailSchema, {
    method: 'POST',
    body,
  });
}

export function saveNote(session: AuthSession, id: string, note: string) {
  return session.request(`/admin/orders/${encodeURIComponent(id)}/note`, null, {
    method: 'PATCH',
    body: { note },
  });
}

const shortageDetails = z.object({ lines: z.array(stockShortageSchema) });

/** 409 STOCK_NOT_ENOUGH bo'lsa — kamomad qatorlari, aks holda null. */
export function shortageOf(e: unknown): StockShortage[] | null {
  if (!isApiError(e, 'STOCK_NOT_ENOUGH')) return null;
  const parsed = shortageDetails.safeParse(e.details);
  return parsed.success ? parsed.data.lines : [];
}

/* ------------------------------------------------------------------ J/K navigatsiya */

const NAV_KEY = 'admin:orders:nav';

/** Ro'yxatdagi tartib (tafsilotda J/K uchun). */
export function rememberOrderSequence(ids: string[]): void {
  try {
    sessionStorage.setItem(NAV_KEY, JSON.stringify(ids.slice(0, 500)));
  } catch {
    // sessionStorage yopiq — J/K ishlamaydi, xolos
  }
}

export function neighbours(id: string): { prev: string | null; next: string | null } {
  try {
    const raw = sessionStorage.getItem(NAV_KEY);
    const ids = z.array(z.string()).safeParse(raw ? JSON.parse(raw) : []);
    const list = ids.success ? ids.data : [];
    const i = list.indexOf(id);
    if (i < 0) return { prev: null, next: null };
    return { prev: list[i - 1] ?? null, next: list[i + 1] ?? null };
  } catch {
    return { prev: null, next: null };
  }
}
