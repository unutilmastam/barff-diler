import type { AuthSession } from '@barff/core';
import { catalogListSchema, categorySchema } from '@barff/shared';
import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

/** Katalog kichik (o'nlab mahsulot) — bir marta to'liq olinadi, qidiruv/filtr brauzerda (oflaynga chidamli). */
export const catalogQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: ['catalog', 'products'],
    queryFn: ({ signal }) => session.request('/products', catalogListSchema, { signal }),
    staleTime: 60_000,
  });

export const categoriesQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: ['catalog', 'categories'],
    queryFn: ({ signal }) => session.request('/categories', z.array(categorySchema), { signal }),
    staleTime: 10 * 60_000,
  });
