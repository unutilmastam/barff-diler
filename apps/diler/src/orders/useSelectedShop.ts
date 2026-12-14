import { useAuth, useOutbox, useSession } from '@barff/core';
import type { Shop } from '@barff/shared';
import { useQuery } from '@tanstack/react-query';
import { shopQuery } from '../shops/api';
import { LOCAL_PREFIX, isLocalShop, pendingShop } from './api';

/** Savatdagi magazin: serverdagi yoki oflayn yaratilgan (navbatdagi) magazin. */
export function useSelectedShop(shopId: string | null): {
  shop: Shop | null;
  loading: boolean;
} {
  const session = useSession();
  const { user } = useAuth();
  const outbox = useOutbox(user?.id ?? null);
  const remote = useQuery({
    ...shopQuery(session, shopId ?? ''),
    enabled: shopId !== null && !isLocalShop(shopId),
  });
  if (!shopId) return { shop: null, loading: false };
  if (isLocalShop(shopId)) {
    const entry = outbox?.find((e) => `${LOCAL_PREFIX}${e.id}` === shopId);
    return { shop: entry ? pendingShop(entry) : null, loading: outbox === null };
  }
  return { shop: remote.data ?? null, loading: remote.isPending };
}
