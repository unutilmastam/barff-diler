import { offlineCached, type AuthSession } from '@barff/core';
import { catalogListSchema, categorySchema } from '@barff/shared';
import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

/** IndexedDB kaliti (docs/13 §9): katalog magazin narx turi bo'yicha alohida saqlanadi. */
export const catalogCacheKey = (shopId: string | null) => `catalog:products:${shopId ?? '-'}`;

/** Katalog kichik (o'nlab mahsulot) — bir marta to'liq olinadi, qidiruv/filtr brauzerda (oflaynga chidamli). */
export const catalogQuery = (session: AuthSession, shopId: string | null = null) =>
  queryOptions({
    queryKey: ['catalog', 'products', shopId],
    queryFn: ({ signal }) =>
      offlineCached(catalogCacheKey(shopId), () =>
        session.request(
          shopId ? `/products?shopId=${encodeURIComponent(shopId)}` : '/products',
          catalogListSchema,
          { signal },
        ),
      )(),
    staleTime: 60_000,
    // Magazin almashganda eski narxlar ko'rinib turadi (skeleton emas), yangisi kelguncha.
    placeholderData: (prev) => prev,
  });

export const categoriesQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: ['catalog', 'categories'],
    queryFn: ({ signal }) =>
      offlineCached('catalog:categories', () =>
        session.request('/categories', z.array(categorySchema), { signal }),
      )(),
    staleTime: 10 * 60_000,
  });
