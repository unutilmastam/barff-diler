import { offlineCached, type AuthSession } from '@barff/core';
import {
  geoReverseResponseSchema,
  geoSuggestResponseSchema,
  shopImageResponseSchema,
  shopListSchema,
  shopPatchResponseSchema,
  shopSchema,
  type ShopCreate,
  type ShopPatch,
  type ShopSort,
} from '@barff/shared';
import type { AddressGeocoder } from '@barff/ui';
import { queryOptions } from '@tanstack/react-query';

/** Xarita kaliti (JS API) — domen bilan cheklangan, brauzer uchun. Geokoder kaliti faqat serverda. */
export const MAPS_KEY: string | undefined = import.meta.env.VITE_YANDEX_MAPS_KEY?.trim()
  ? import.meta.env.VITE_YANDEX_MAPS_KEY
  : undefined;

/** Kalit yo'q bo'lsa — Denov markazi (docs/13: asosiy hudud). */
export const DEFAULT_CENTER = { lat: 38.2672, lng: 67.8987 };

export interface ShopFilters {
  q: string;
  mine: boolean;
  debt: boolean;
  stale: boolean;
  sort: ShopSort;
}

export interface Here {
  lat: number;
  lng: number;
}

export function shopsPath(f: ShopFilters, near: Here | null, limit = 200): string {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.mine) p.set('mine', '1');
  if (f.debt) p.set('debt', '1');
  if (f.stale) p.set('stale', '1');
  // GPS bo'lmasa "yaqinlik" — oxirgi buyurtma bo'yicha.
  p.set('sort', f.sort === 'near' && !near ? 'lastOrder' : f.sort);
  if (near) p.set('near', `${near.lat.toFixed(5)},${near.lng.toFixed(5)}`);
  p.set('limit', String(limit));
  return `/shops?${p.toString()}`;
}

/** Filtrsiz ro'yxat — offline keshda (docs/13 §9); qidiruv natijalari keshlanmaydi. */
const isDefault = (f: ShopFilters) => !f.q.trim() && !f.mine && !f.debt && !f.stale;
export const SHOPS_CACHE_KEY = 'shops:list';

/** GPS kichik siljishlarda so'rov qayta yuborilmasin — ~100 m ga yaxlitlanadi. */
const nearKey = (near: Here | null) =>
  near ? `${near.lat.toFixed(3)},${near.lng.toFixed(3)}` : null;

export const shopsQuery = (session: AuthSession, f: ShopFilters, near: Here | null) =>
  queryOptions({
    queryKey: ['shops', 'list', f, nearKey(near)],
    queryFn: ({ signal }) => {
      const fetcher = () => session.request(shopsPath(f, near), shopListSchema, { signal });
      return isDefault(f) ? offlineCached(SHOPS_CACHE_KEY, fetcher)() : fetcher();
    },
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

export const shopQuery = (session: AuthSession, id: string) =>
  queryOptions({
    queryKey: ['shops', 'one', id],
    queryFn: ({ signal }) =>
      offlineCached(`shops:one:${id}`, () =>
        session.request(`/shops/${encodeURIComponent(id)}`, shopSchema, { signal }),
      )(),
    staleTime: 30_000,
  });

export function createShop(session: AuthSession, body: ShopCreate) {
  return session.request('/shops', shopSchema, { method: 'POST', body });
}

export function patchShop(session: AuthSession, id: string, body: ShopPatch) {
  return session.request(`/shops/${encodeURIComponent(id)}`, shopPatchResponseSchema, {
    method: 'PATCH',
    body,
  });
}

export function uploadShopPhoto(session: AuthSession, photo: Blob) {
  return session.request('/shop-photos', shopImageResponseSchema, {
    method: 'POST',
    rawBody: photo,
    timeoutMs: 60_000,
  });
}

/** AddressPicker uchun server proksi (kalit brauzerga chiqmaydi, docs/13 §7.1). */
export function shopGeocoder(session: AuthSession): AddressGeocoder {
  return {
    reverse: (lat, lng, signal) =>
      session.request(
        `/geo/reverse?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`,
        geoReverseResponseSchema,
        { signal },
      ),
    suggest: (q, near, signal) =>
      session.request(
        `/geo/suggest?${new URLSearchParams({
          q,
          lat: near.lat.toFixed(5),
          lng: near.lng.toFixed(5),
        }).toString()}`,
        geoSuggestResponseSchema,
        { signal },
      ),
  };
}
