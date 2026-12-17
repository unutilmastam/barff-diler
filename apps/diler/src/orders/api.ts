import {
  flushOutbox,
  isApiError,
  offlineCached,
  outboxAdd,
  realtimeQueryOptions,
  type AuthSession,
  type OutboxEntry,
} from '@barff/core';
import {
  DEFAULT_CREDIT_LIMIT,
  agentConfigSchema,
  agentHomeSchema,
  agentStatsSchema,
  frequentProductsSchema,
  orderDetailSchema,
  orderListSchema,
  shopSchema,
  type AgentOrderTab,
  type OrderCreate,
  type OrderDetail,
  type OrderStatus,
  type OrderUpdate,
  type Shop,
  type ShopCreate,
  type StatsPeriod,
} from '@barff/shared';
import { queryOptions } from '@tanstack/react-query';

/**
 * Buyurtma API (docs/13 §11) va offline navbat (docs/13 §9). Offline yaratilgan magazin
 * vaqtincha `local:<clientId>` id bilan tanlanadi; buyurtma `shopClientId` bilan yuboriladi.
 */
export const LOCAL_PREFIX = 'local:';
export const isLocalShop = (id: string | null): id is string =>
  id?.startsWith(LOCAL_PREFIX) ?? false;
export const localShopId = (clientId: string) => `${LOCAL_PREFIX}${clientId}`;
/** `useParams({ strict: false })` natijasidan satr parametr. */
export function routeParam(params: unknown, key: string): string {
  if (params && typeof params === 'object' && key in params) {
    const v = (params as Record<string, unknown>)[key];
    if (typeof v === 'string') return v;
  }
  return '';
}
/** Katalog/narx uchun — offline magazin hali serverda yo'q, standart narx turi. */
export const serverShopId = (id: string | null) => (isLocalShop(id) ? null : id);

export const CONFIG_CACHE_KEY = 'agent:config';

export const agentConfigQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: ['agent', 'config'],
    queryFn: ({ signal }) =>
      offlineCached(CONFIG_CACHE_KEY, () =>
        session.request('/agent/config', agentConfigSchema, { signal }),
      )(),
    staleTime: 5 * 60_000,
  });

export const agentHomeQuery = (session: AuthSession, near: { lat: number; lng: number } | null) =>
  queryOptions({
    queryKey: ['agent', 'home', near ? `${near.lat.toFixed(3)},${near.lng.toFixed(3)}` : null],
    queryFn: ({ signal }) => {
      const q = near ? `?lat=${near.lat.toFixed(5)}&lng=${near.lng.toFixed(5)}` : '';
      return offlineCached('agent:home', () =>
        session.request(`/agent/home${q}`, agentHomeSchema, { signal }),
      )();
    },
    ...realtimeQueryOptions,
    placeholderData: (prev) => prev,
  });

export interface OrdersFilter {
  tab: AgentOrderTab;
  status: OrderStatus | null;
  shopId: string | null;
}

export const agentOrdersQuery = (session: AuthSession, f: OrdersFilter) =>
  queryOptions({
    queryKey: ['agent', 'orders', f],
    queryFn: ({ signal }) => {
      const p = new URLSearchParams({ tab: f.tab, limit: '50' });
      if (f.status) p.set('status', f.status);
      if (f.shopId) p.set('shopId', f.shopId);
      const fetcher = () =>
        session.request(`/agent/orders?${p.toString()}`, orderListSchema, { signal });
      return !f.status && !f.shopId ? offlineCached(`agent:orders:${f.tab}`, fetcher)() : fetcher();
    },
    ...realtimeQueryOptions,
    placeholderData: (prev) => prev,
  });

export const orderQuery = (session: AuthSession, id: string) =>
  queryOptions({
    queryKey: ['orders', 'one', id],
    queryFn: ({ signal }) =>
      offlineCached(`orders:one:${id}`, () =>
        session.request(`/orders/${encodeURIComponent(id)}`, orderDetailSchema, { signal }),
      )(),
    ...realtimeQueryOptions,
  });

export const agentStatsQuery = (session: AuthSession, period: StatsPeriod) =>
  queryOptions({
    queryKey: ['agent', 'stats', period],
    queryFn: ({ signal }) =>
      session.request(`/agent/stats?period=${period}`, agentStatsSchema, { signal }),
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

export const frequentQuery = (session: AuthSession, shopId: string | null) =>
  queryOptions({
    queryKey: ['shops', 'frequent', shopId],
    queryFn: ({ signal }) =>
      offlineCached(`shops:frequent:${shopId ?? '-'}`, () =>
        session.request(
          `/shops/${encodeURIComponent(shopId ?? '')}/frequent-products`,
          frequentProductsSchema,
          { signal },
        ),
      )(),
    enabled: shopId !== null && !isLocalShop(shopId),
    staleTime: 5 * 60_000,
  });

/* ------------------------------------------------------------------ yuborish */

export function postOrder(session: AuthSession, body: OrderCreate): Promise<OrderDetail> {
  return session.request('/orders', orderDetailSchema, {
    method: 'POST',
    body,
    headers: { 'idempotency-key': body.clientId },
  });
}

export function patchOrder(session: AuthSession, id: string, body: OrderUpdate) {
  return session.request(`/orders/${encodeURIComponent(id)}`, orderDetailSchema, {
    method: 'PATCH',
    body,
  });
}

export function transitionOrder(
  session: AuthSession,
  id: string,
  body: { to: OrderStatus; note?: string; version?: number },
) {
  return session.request(`/orders/${encodeURIComponent(id)}/transition`, orderDetailSchema, {
    method: 'POST',
    body,
  });
}

export type SubmitResult =
  { kind: 'sent'; order: OrderDetail } | { kind: 'queued'; clientId: string };

/**
 * Buyurtmani yuborish: internet bo'lsa — darhol; tarmoq xatosi bo'lsa — navbatga (outbox) va
 * keyin avtomatik. Server rad etsa (minimal summa, limit) — xato tashlanadi, navbatga tushmaydi.
 */
export async function submitOrder(
  session: AuthSession,
  userId: string,
  body: OrderCreate,
  meta: { label: string; amount: number },
): Promise<SubmitResult> {
  const queue = async () => {
    await outboxAdd({
      id: body.clientId,
      kind: 'order',
      userId,
      body: { ...body, offlineCreatedAt: body.offlineCreatedAt ?? new Date().toISOString() },
      label: meta.label,
      amount: meta.amount,
      dependsOn: body.shopClientId ?? null,
    });
    return { kind: 'queued', clientId: body.clientId } as const;
  };
  // Magazin hali navbatda — buyurtma ham navbatga (magazin oldin ketadi).
  if (body.shopClientId || !navigator.onLine) return queue();
  try {
    return { kind: 'sent', order: await postOrder(session, body) };
  } catch (e) {
    if (isApiError(e) && (e.isNetwork || e.status >= 500)) return queue();
    throw e;
  }
}

/** Offline yaratilgan magazin — navbatga. */
export async function queueShop(
  userId: string,
  body: ShopCreate & { clientId: string },
): Promise<void> {
  await outboxAdd({
    id: body.clientId,
    kind: 'shop',
    userId,
    body: { ...body, force: true },
    label: body.name,
    amount: null,
    dependsOn: null,
  });
}

/** Navbatdagi magazinni ekranda ko'rsatish uchun vaqtinchalik `Shop`. */
export function pendingShop(entry: OutboxEntry): Shop {
  const b = entry.body as ShopCreate;
  const at = new Date(entry.createdAt).toISOString();
  return {
    id: localShopId(entry.id),
    name: b.name,
    ownerFullName: b.ownerFullName,
    ownerPhone: b.ownerPhone,
    extraPhone: b.extraPhone ?? null,
    addressText: b.addressText,
    landmark: b.landmark ?? null,
    lat: b.lat,
    lng: b.lng,
    geoPrecision: b.geoPrecision,
    region: b.region ?? '',
    district: b.district ?? '',
    photoUrl: null,
    ownerPhotoUrl: null,
    status: 'ACTIVE',
    debt: 0,
    creditLimit: b.creditLimit ?? DEFAULT_CREDIT_LIMIT,
    lastOrderAt: null,
    isMine: true,
    canEdit: false,
    createdByName: null,
    distanceM: null,
    createdAt: at,
    updatedAt: at,
  };
}

/** Navbat yozuvini serverga yuborish (useOutboxSync uchun). */
export async function sendOutboxEntry(session: AuthSession, e: OutboxEntry): Promise<void> {
  if (e.kind === 'shop') {
    await session.request('/shops', shopSchema, { method: 'POST', body: e.body });
    return;
  }
  const body = e.body as OrderCreate;
  await postOrder(session, body);
}

export function flushNow(session: AuthSession, userId: string) {
  return flushOutbox(userId, (e) => sendOutboxEntry(session, e));
}
