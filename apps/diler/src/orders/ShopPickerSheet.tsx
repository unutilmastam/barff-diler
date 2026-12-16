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
  cn,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, LocateFixed, MapPin, Plus, Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { shopsQuery, type ShopFilters } from '../shops/api';
import { ShopFormSheet } from '../shops/ShopFormSheet';
import { DebtBadge, OwnerAvatar } from '../shops/ShopRow';
import type { HereState } from '../shops/useHere';

/** B67: "yaqin" tavsiyasi — joriy joydan shu masofagacha bo'lgan eng yaqin magazinlar. */
const NEARBY_MAX_M = 5_000;
const NEARBY_COUNT = 3;

/** Magazin tanlash (docs/13 §5.1 A/B): qidiruv, yaqin magazinlar tavsiyasi, "Yangi magazin". */
export function ShopPickerSheet({
  open,
  onOpenChange,
  here,
  onPick,
  selectedId = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  here: HereState;
  onPick: (shop: Shop) => void;
  selectedId?: string | null;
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
          <div className="pb-4">
            <ShopChoiceList
              here={here}
              selectedId={selectedId}
              onPick={onPick}
              onCreate={() => {
                setCreating(true);
              }}
            />
          </div>
        ) : null}
      </Sheet>
      <NewShopSheet open={creating} onOpenChange={setCreating} onPick={onPick} />
    </>
  );
}

/** "Yangi magazin" formasi: saqlangach (yoki mavjudi tanlangach) darhol tanlanadi. */
export function NewShopSheet({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (shop: Shop) => void;
}) {
  if (!open) return null;
  return (
    <ShopFormSheet
      open
      onOpenChange={onOpenChange}
      mode={{ kind: 'create' }}
      onSaved={(shop) => {
        onOpenChange(false);
        onPick(shop);
      }}
      onPickExisting={(id) => {
        onOpenChange(false);
        onPick({ id } as Shop);
      }}
    />
  );
}

/**
 * B67: magazinlar ro'yxati — qidiruv, "Yangi magazin", tepada joriy joyga yaqin
 * magazinlar (tavsiya), keyin barcha magazinlar. Qatorda: egasining surati,
 * magazin nomi, egasining ismi, manzil, masofa, qarz.
 */
export function ShopChoiceList({
  here,
  onPick,
  onCreate,
  selectedId = null,
}: {
  here: HereState;
  onPick: (shop: Shop) => void;
  onCreate: () => void;
  selectedId?: string | null;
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
        <Skeleton className="h-[4.5rem]" />
        <Skeleton className="h-[4.5rem]" />
        <Skeleton className="h-[4.5rem]" />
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
    const items = shops.data.items;
    const searching = query.trim().length > 0;
    const nearby = searching
      ? []
      : items
          .filter((s) => s.distanceM !== null && s.distanceM <= NEARBY_MAX_M)
          .slice(0, NEARBY_COUNT);
    const nearIds = new Set(nearby.map((s) => s.id));
    const rest = items.filter((s) => !nearIds.has(s.id));
    const row = (shop: Shop, recommended: boolean) => (
      <li key={shop.id}>
        <ShopChoiceRow
          shop={shop}
          recommended={recommended}
          selected={shop.id === selectedId}
          onPick={onPick}
        />
      </li>
    );
    list = (
      <div className="flex flex-col gap-4">
        {nearby.length > 0 ? (
          <section aria-labelledby="shop-choice-near" className="flex flex-col gap-2">
            <h3
              id="shop-choice-near"
              className="flex items-center gap-1.5 text-sm font-semibold text-primary"
            >
              <LocateFixed aria-hidden className="size-4" />
              {t('orders.checkout.nearby')}
            </h3>
            <ul className="flex flex-col gap-2">{nearby.map((s) => row(s, true))}</ul>
          </section>
        ) : null}
        {rest.length > 0 ? (
          <section aria-labelledby="shop-choice-all" className="flex flex-col gap-2">
            <h3 id="shop-choice-all" className="text-sm font-semibold text-2">
              {searching ? t('orders.checkout.found') : t('orders.checkout.allShops')}
            </h3>
            <ul className="flex flex-col gap-2">{rest.map((s) => row(s, false))}</ul>
          </section>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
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

function ShopChoiceRow({
  shop,
  recommended,
  selected,
  onPick,
}: {
  shop: Shop;
  recommended: boolean;
  selected: boolean;
  onPick: (shop: Shop) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => {
        onPick(shop);
      }}
      className={cn(
        'flex min-h-[4.5rem] w-full items-center gap-3 rounded-lg border bg-surface p-3 text-left transition-colors duration-(--dur) hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none',
        selected || recommended ? 'border-primary' : 'border-border',
        selected && 'bg-primary-soft',
      )}
    >
      <OwnerAvatar shop={shop} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate font-semibold">{shop.name}</span>
        <span className="truncate text-sm text-2">{shop.ownerFullName}</span>
        <span className="flex items-center gap-1 truncate text-xs text-3">
          <MapPin aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">{shop.addressText}</span>
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {selected ? <CheckCircle2 aria-hidden className="size-5 text-primary" /> : null}
        {shop.distanceM !== null ? (
          <span
            className={cn(
              'text-xs tabular-nums',
              recommended ? 'font-semibold text-primary' : 'text-3',
            )}
          >
            {formatDistance(shop.distanceM)}
          </span>
        ) : null}
        <DebtBadge debt={shop.debt} />
      </span>
    </button>
  );
}
