import { useSession } from '@barff/core';
import { formatDistance, type Shop } from '@barff/shared';
import {
  Button,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  Sheet,
  Skeleton,
  SkeletonGroup,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { shopsQuery, type ShopFilters } from '../shops/api';
import { ShopFormSheet } from '../shops/ShopFormSheet';
import { DebtBadge, ShopAvatar } from '../shops/ShopRow';
import type { HereState } from '../shops/useHere';

/** Magazin tanlash (docs/13 §5.1 A/B): qidiruv, yaqinlik tartibi, "Yangi magazin". */
export function ShopPickerSheet({
  open,
  onOpenChange,
  here,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  here: HereState;
  onPick: (shop: Shop) => void;
}) {
  const { t } = useTranslation();
  const [creating, setCreating] = useState(false);
  // Tezlik (docs/15 §C, INP): bosilganda avval oyna chiziladi, ro'yxat — keyingi kadrda.
  const bodyOpen = useDeferredValue(open);
  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        side="bottom"
        title={t('orders.checkout.pickShop')}
        className="h-[85dvh]"
      >
        {open && bodyOpen ? (
          <PickerBody
            here={here}
            onPick={onPick}
            onCreate={() => {
              setCreating(true);
            }}
          />
        ) : null}
      </Sheet>
      {creating ? (
        <ShopFormSheet
          open
          onOpenChange={setCreating}
          mode={{ kind: 'create' }}
          onSaved={(shop) => {
            setCreating(false);
            onPick(shop);
          }}
          onPickExisting={(id) => {
            setCreating(false);
            onPick({ id } as Shop);
          }}
        />
      ) : null}
    </>
  );
}

function PickerBody({
  here,
  onPick,
  onCreate,
}: {
  here: HereState;
  onPick: (shop: Shop) => void;
  onCreate: () => void;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const [q, setQ] = useState('');
  const query = useDeferredValue(q);
  const near = here.status === 'ok' ? here.here : null;
  const filters: ShopFilters = { q: query, mine: false, debt: false, stale: false, sort: 'near' };
  const shops = useQuery(shopsQuery(session, filters, near));

  let list;
  if (shops.isPending) {
    list = (
      <SkeletonGroup className="flex flex-col gap-2">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </SkeletonGroup>
    );
  } else if (shops.isError) {
    list = (
      <ErrorState
        title={t('shops.loadError')}
        description={t('common.networkError')}
        retryLabel={t('common.retry')}
        retrying={shops.isFetching}
        onRetry={() => void shops.refetch()}
      />
    );
  } else if (shops.data.items.length === 0) {
    list = (
      <EmptyState
        icon={<Icon.DealerShop aria-hidden />}
        title={t('shops.emptyTitle')}
        description={t('orders.checkout.noShops')}
      />
    );
  } else {
    list = (
      <ul className="flex flex-col gap-2">
        {shops.data.items.map((shop) => (
          <li key={shop.id}>
            <button
              type="button"
              onClick={() => {
                onPick(shop);
              }}
              className="flex min-h-16 w-full items-center gap-3 rounded-lg border border-border bg-surface p-3 text-left transition-colors duration-(--dur) hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
            >
              <ShopAvatar shop={shop} className="size-10" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{shop.name}</span>
                <span className="block truncate text-sm text-2">
                  {shop.ownerFullName} · {shop.addressText}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                {shop.distanceM !== null ? (
                  <span className="text-xs text-3 tabular-nums">
                    {formatDistance(shop.distanceM)}
                  </span>
                ) : null}
                <DebtBadge debt={shop.debt} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-4">
      <Input
        type="search"
        inputMode="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
        }}
        placeholder={t('shops.search')}
        aria-label={t('shops.searchLabel')}
        iconLeft={<Search aria-hidden />}
      />
      <Button variant="secondary" iconLeft={<Plus aria-hidden />} onClick={onCreate}>
        {t('shops.new')}
      </Button>
      {list}
    </div>
  );
}
