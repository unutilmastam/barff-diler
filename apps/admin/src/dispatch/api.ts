import type { AuthSession } from '@barff/core';
import {
  dispatchAssignResultSchema,
  dispatchBoardSchema,
  type DispatchAssignInput,
  type DispatchBoard,
  type DispatchOrder,
} from '@barff/shared';
import { queryOptions } from '@tanstack/react-query';

/** Dispetcher (B13): doska har 10 s yangilanadi (polling, docs/01). */
export const DISPATCH_KEY = ['admin', 'dispatch'] as const;
export const DISPATCH_POLL_MS = 10_000;

export const dispatchQuery = (session: AuthSession, date: string) =>
  queryOptions({
    queryKey: [...DISPATCH_KEY, date],
    queryFn: ({ signal }) =>
      session.request(`/admin/dispatch?date=${date}`, dispatchBoardSchema, { signal }),
    refetchInterval: DISPATCH_POLL_MS,
    refetchIntervalInBackground: false,
    placeholderData: (prev) => prev,
  });

export function assignOrders(session: AuthSession, body: DispatchAssignInput) {
  return session.request('/admin/dispatch/assign', dispatchAssignResultSchema, {
    method: 'POST',
    body,
  });
}

/** Kuryerdan qaytarib olish (ASSIGNED → READY): reys bo'shasa server uni o'chiradi. */
export function unassign(session: AuthSession, order: Pick<DispatchOrder, 'id' | 'version'>) {
  return session.request(`/orders/${encodeURIComponent(order.id)}/transition`, null, {
    method: 'POST',
    body: { to: 'READY' },
    headers: { 'if-match': String(order.version) },
  });
}

/** Kuryerning hozirgi (tugamagan) reyslari. */
export function tripsOf(board: DispatchBoard, courierId: string) {
  return board.trips.filter((t) => t.courierId === courierId);
}

/** Toshkent kuni (`YYYY-MM-DD`). */
export function tashkentDay(offsetDays = 0, now = new Date()): string {
  const d = new Date(now.getTime() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(d);
}
