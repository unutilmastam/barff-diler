import type { AuthSession } from '@barff/core';
import { orderDetailSchema, warehouseSentListSchema, type WarehouseSentTab } from '@barff/shared';
import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { OMBOR_KEY } from '../queue/api';

/** B51: yuborilganlar — kuryer holati o'zgarib turadi: 20 s da yangilanadi. */
export const SENT_POLL_MS = 20_000;

export const sentQuery = (session: AuthSession, tab: WarehouseSentTab) =>
  queryOptions({
    queryKey: [...OMBOR_KEY, 'sent', tab],
    queryFn: ({ signal }) =>
      session.request(`/warehouse/sent?tab=${tab}&limit=50`, warehouseSentListSchema, { signal }),
    refetchInterval: SENT_POLL_MS,
    refetchIntervalInBackground: false,
    placeholderData: keepPreviousData,
  });

export const sentOrderQuery = (session: AuthSession, id: string) =>
  queryOptions({
    queryKey: [...OMBOR_KEY, 'sent-order', id],
    queryFn: ({ signal }) =>
      session.request(`/orders/${encodeURIComponent(id)}`, orderDetailSchema, { signal }),
    refetchInterval: SENT_POLL_MS,
    refetchIntervalInBackground: false,
  });

/** ISO (UTC) → "14.12 · 15:30" (Toshkent). */
export function shortDateTime(iso: string | null): string {
  if (!iso) return '—';
  const parts = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Asia/Tashkent',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('day')}.${get('month')} · ${get('hour')}:${get('minute')}`;
}
