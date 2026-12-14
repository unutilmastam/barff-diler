import type { AuthSession } from '@barff/core';
import {
  adminProductListSchema,
  adminProductSchema,
  categorySchema,
  priceListItemsResponseSchema,
  priceListSchema,
  productImageResponseSchema,
  type PriceListCreate,
  type PriceListItemsUpdate,
  type PriceListPatch,
  type ProductInput,
  type ProductPatch,
} from '@barff/shared';
import { compressImage } from '@barff/ui';
import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

/** Admin katalog so'rovlari — bitta kalit daraxti, o'zgarishdan keyin `['admin','catalog']` yangilanadi. */
export const CATALOG_KEY = ['admin', 'catalog'] as const;

export const adminProductsQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...CATALOG_KEY, 'products'],
    queryFn: ({ signal }) => session.request('/admin/products', adminProductListSchema, { signal }),
  });

export const adminProductQuery = (session: AuthSession, id: string) =>
  queryOptions({
    queryKey: [...CATALOG_KEY, 'product', id],
    queryFn: ({ signal }) =>
      session.request(`/admin/products/${encodeURIComponent(id)}`, adminProductSchema, { signal }),
  });

export const categoriesQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...CATALOG_KEY, 'categories'],
    queryFn: ({ signal }) => session.request('/categories', z.array(categorySchema), { signal }),
    staleTime: 10 * 60_000,
  });

export const priceListsQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: [...CATALOG_KEY, 'price-lists'],
    queryFn: ({ signal }) =>
      session.request('/admin/price-lists', z.array(priceListSchema), { signal }),
  });

export const priceListItemsQuery = (session: AuthSession, id: number) =>
  queryOptions({
    queryKey: [...CATALOG_KEY, 'price-list-items', id],
    queryFn: ({ signal }) =>
      session.request(`/admin/price-lists/${String(id)}/items`, priceListItemsResponseSchema, {
        signal,
      }),
  });

/* ------------------------------------------------------------------ o'zgartirish */

/** B35: mahsulot formasidan yangi kategoriya. */
export function createCategory(session: AuthSession, name: string) {
  return session.request('/admin/categories', categorySchema, { method: 'POST', body: { name } });
}

export function createProduct(session: AuthSession, body: ProductInput) {
  return session.request('/admin/products', adminProductSchema, { method: 'POST', body });
}

export function updateProduct(session: AuthSession, id: string, body: ProductPatch) {
  return session.request(`/admin/products/${encodeURIComponent(id)}`, adminProductSchema, {
    method: 'PATCH',
    body,
  });
}

export function deleteProduct(session: AuthSession, id: string) {
  return session.request(`/admin/products/${encodeURIComponent(id)}`, null, { method: 'DELETE' });
}

/**
 * Rasm: brauzerda 800 px WebP (asosiy) + 200/400 px variantlar (docs/15 §C). Server rasmni
 * qayta ishlamaydi (native modul yo'q). Variant yuklanmasa ham asosiy rasm ishlaydi.
 */
export async function uploadProductImage(session: AuthSession, file: Blob) {
  const main = await compressImage(file, { maxSize: 800, quality: 0.82, type: 'image/webp' });
  const saved = await session.request('/admin/product-images', productImageResponseSchema, {
    method: 'POST',
    rawBody: main,
  });
  if (main.type === 'image/webp') {
    await Promise.allSettled(
      ([200, 400] as const).map(async (w) => {
        const v = await compressImage(file, { maxSize: w, quality: 0.8, type: 'image/webp' });
        if (v.type !== 'image/webp') return;
        await session.request(
          `/admin/product-images?for=${encodeURIComponent(saved.key)}&width=${String(w)}`,
          productImageResponseSchema,
          { method: 'POST', rawBody: v },
        );
      }),
    );
  }
  return saved;
}

export function createPriceList(session: AuthSession, body: PriceListCreate) {
  return session.request('/admin/price-lists', priceListSchema, { method: 'POST', body });
}

export function patchPriceList(session: AuthSession, id: number, body: PriceListPatch) {
  return session.request(`/admin/price-lists/${String(id)}`, priceListSchema, {
    method: 'PATCH',
    body,
  });
}

export function savePriceListItems(session: AuthSession, id: number, body: PriceListItemsUpdate) {
  return session.request(`/admin/price-lists/${String(id)}/items`, priceListItemsResponseSchema, {
    method: 'PUT',
    body,
  });
}
