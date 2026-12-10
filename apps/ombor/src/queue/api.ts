import { isApiError, openPdf, type AuthSession } from '@barff/core';
import {
  pickListSchema,
  stockShortageSchema,
  warehouseCourierListSchema,
  warehouseOrderDetailSchema,
  warehouseQueueSchema,
  type OrderStatus,
  type PickLineInput,
  type StockShortage,
} from '@barff/shared';
import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

/** Ombor navbati (B12): har 10 s yangilanadi (polling, docs/01). */
export const OMBOR_KEY = ['ombor'] as const;
export const QUEUE_POLL_MS = 10_000;

export type DayFilter = 'all' | 'today' | 'tomorrow';

/** Toshkent bo'yicha kun (`YYYY-MM-DD`). */
export function tashkentDay(offsetDays = 0, now = new Date()): string {
  const d = new Date(now.getTime() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(d);
}

export function dayOf(f: DayFilter): string | null {
  if (f === 'all') return null;
  return tashkentDay(f === 'today' ? 0 : 1);
}

export const queueQuery = (session: AuthSession, day: DayFilter) =>
  queryOptions({
    queryKey: [...OMBOR_KEY, 'queue', day],
    queryFn: ({ signal }) => {
      const date = dayOf(day);
      const path = date ? `/warehouse/queue?date=${date}` : '/warehouse/queue';
      return session.request(path, warehouseQueueSchema, { signal });
    },
    refetchInterval: QUEUE_POLL_MS,
    refetchIntervalInBackground: false,
    placeholderData: (prev) => prev,
  });

export const pickListQuery = (session: AuthSession, date: string) =>
  queryOptions({
    queryKey: [...OMBOR_KEY, 'pick-list', date],
    queryFn: ({ signal }) =>
      session.request(`/warehouse/pick-list?date=${date}`, pickListSchema, { signal }),
    refetchInterval: QUEUE_POLL_MS,
    refetchIntervalInBackground: false,
  });

export const orderQuery = (session: AuthSession, id: string) =>
  queryOptions({
    queryKey: [...OMBOR_KEY, 'order', id],
    queryFn: ({ signal }) =>
      session.request(`/warehouse/orders/${encodeURIComponent(id)}`, warehouseOrderDetailSchema, {
        signal,
      }),
    refetchInterval: QUEUE_POLL_MS,
    refetchIntervalInBackground: false,
  });

export const couriersQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...OMBOR_KEY, 'couriers'],
    queryFn: ({ signal }) =>
      session.request('/warehouse/couriers', warehouseCourierListSchema, { signal }),
    staleTime: 5_000,
  });

export interface TransitionBody {
  to: OrderStatus;
  note?: string;
  allowShortage?: boolean;
  items?: PickLineInput[];
  courierId?: string;
  photoKey?: string;
}

export function transition(
  session: AuthSession,
  id: string,
  body: TransitionBody,
  version: number,
) {
  // Javob kerak emas: navbat va tafsilot so'rovlari keyin yangilanadi.
  return session.request(`/orders/${encodeURIComponent(id)}/transition`, null, {
    method: 'POST',
    body,
    headers: { 'if-match': String(version) },
  });
}

const photoResultSchema = z.object({ key: z.string(), url: z.string() });

/** Tayyor yuk rasmi (ixtiyoriy): WebP, ≤ 2 MB. */
export function uploadPackedPhoto(session: AuthSession, photo: Blob) {
  return session.request('/warehouse/packed-photos', photoResultSchema, {
    method: 'POST',
    rawBody: photo,
  });
}

export function openInvoice(session: AuthSession, id: string): Promise<void> {
  return openPdf(session, `/orders/${encodeURIComponent(id)}/invoice.pdf`);
}

const shortageDetails = z.object({ lines: z.array(stockShortageSchema) });

/** 409 STOCK_NOT_ENOUGH bo'lsa — kamomad qatorlari, aks holda null. */
export function shortageOf(e: unknown): StockShortage[] | null {
  if (!isApiError(e, 'STOCK_NOT_ENOUGH')) return null;
  const parsed = shortageDetails.safeParse(e.details);
  return parsed.success ? parsed.data.lines : [];
}

/* ------------------------------------------------------------------ belgilashlar (planshetda saqlanadi) */

/** Qator holati: `ok` — to'liq olindi; `issue` — kamomad (haqiqiy miqdor + izoh). */
export type PickMark = { kind: 'ok' } | { kind: 'issue'; picked: number; note: string };
export type PickMarks = Record<string, PickMark>;

const marksSchema = z.record(
  z.string(),
  z.union([
    z.object({ kind: z.literal('ok') }),
    z.object({ kind: z.literal('issue'), picked: z.number().int().min(0), note: z.string() }),
  ]),
);

// v2: `picked` — DONADA (SAVOLLAR #128); eski (blokdagi) belgilar o'qilmaydi.
const marksKey = (id: string) => `ombor:pick2:${id}`;

export function loadMarks(id: string): PickMarks {
  try {
    const raw = localStorage.getItem(marksKey(id));
    const parsed = marksSchema.safeParse(raw ? JSON.parse(raw) : {});
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

export function saveMarks(id: string, marks: PickMarks): void {
  try {
    if (Object.keys(marks).length === 0) localStorage.removeItem(marksKey(id));
    else localStorage.setItem(marksKey(id), JSON.stringify(marks));
  } catch {
    // saqlanmaydi — sahifa yangilansa belgilar yo'qoladi, xolos
  }
}
