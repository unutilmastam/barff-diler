import type { AuthSession } from '@barff/core';
import {
  adminProductListSchema,
  adminProductSchema,
  categorySchema,
  priceListItemsResponseSchema,
  priceListSchema,
} from '@barff/shared';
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
