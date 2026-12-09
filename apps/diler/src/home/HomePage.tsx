import { useAuth, useSession } from '@barff/core';
import { formatDistance, formatMoneyShort, type Shop } from '@barff/shared';
import {
  EmptyState,
  ErrorState,
  Icon,
  PageBody,
  Sheet,
  Skeleton,
  SkeletonGroup,
  StatCard,
  cn,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronRight, Plus, Store } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCartStore } from '../cart/store';
import { homeDate } from './date';
import { agentHomeQuery } from '../orders/api';
import { OrderCard } from '../orders/OrderCard';
import { ShopPickerSheet } from '../orders/ShopPickerSheet';
import { DebtBadge, ShopAvatar } from '../shops/ShopRow';
import { useHere } from '../shops/useHere';

function greetingKey(now: Date): 'morning' | 'day' | 'evening' {
  const h = Number(
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', timeZone: 'Asia/Tashkent' }).format(now),
  );
  return h < 11 ? 'morning' : h < 18 ? 'day' : 'evening';
}

/** Bosh ekran (docs/13 §2). */
export function HomePage() {
  const { t, i18n } = useTranslation();
  const session = useSession();
  const { user } = useAuth();
  const navigate = useNavigate();
  const here = useHere();
  const setShop = useCartStore((s) => s.setShop);
  const near = here.status === 'ok' ? { lat: here.here.lat, lng: here.here.lng } : null;
  const home = useQuery(agentHomeQuery(session, near));
  const [choosing, setChoosing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [now] = useState(() => new Date());

  const startFromShop = (shop: Pick<Shop, 'id'>) => {
    setShop(shop.id);
    setPicking(false);
    void navigate({ to: '/catalog' });
  };

  const firstName =
    user?.fullName
      .replace(/^MOCK\s+/, '')
      .split(/\s+/)
      .at(-1) ?? '';
  const dateText = homeDate(now, i18n.language);

  let content;
  if (home.isPending) {
    content = (
      <SkeletonGroup className="flex flex-col gap-3">
        <div className="flex gap-3">
          <Skeleton className="h-24 w-40" />
          <Skeleton className="h-24 w-40" />
        </div>
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </SkeletonGroup>
    );
  } else if (home.isError) {
    content = (
      <ErrorState
        title={t('home.loadError')}
        description={t('common.networkError')}
        retryLabel={t('common.retry')}
        retrying={home.isFetching}
        onRetry={() => void home.refetch()}
      />
    );
  } else {
    const d = home.data;
    content = (
      <>
        <section aria-label={t('home.today')}>
          <h2 className="sr-only">{t('home.today')}</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label={t('home.orders')} value={String(d.today.orders)} />
            <StatCard label={t('home.amount')} value={formatMoneyShort(d.today.amount)} />
            <StatCard label={t('home.newShops')} value={String(d.today.newShops)} />
            <StatCard label={t('home.delivered')} value={String(d.today.delivered)} />
          </div>
        </section>

        {d.nearby.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h2 className="font-heading text-md font-bold">{t('home.nearby')}</h2>
            <ul className="flex flex-col gap-2">
              {d.nearby.map((shop) => (
                <li key={shop.id}>
                  <button
                    type="button"
                    onClick={() => {
                      startFromShop(shop);
                    }}
                    className="flex min-h-16 w-full items-center gap-3 rounded-lg border border-border bg-surface p-3 text-left transition-colors duration-(--dur) hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
                  >
                    <ShopAvatar shop={shop} className="size-10" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{shop.name}</span>
                      <span className="block truncate text-sm text-2">
                        {[
                          shop.distanceM !== null ? formatDistance(shop.distanceM) : null,
                          shop.lastOrderAt
                            ? t('home.lastOrder', { days: daysAgo(shop.lastOrderAt, now) })
                            : t('home.noOrders'),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <DebtBadge debt={shop.debt} />
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-3" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-heading text-md font-bold">
              {t('home.active')} {d.activeCount > 0 ? `(${String(d.activeCount)})` : ''}
            </h2>
            {d.activeCount > 0 ? (
              <Link to="/orders" className="text-sm font-semibold text-primary">
                {t('home.all')}
              </Link>
            ) : null}
          </div>
          {d.active.length === 0 ? (
            <EmptyState
              icon={<Icon.OrderTimeline aria-hidden />}
              title={t('home.noActive')}
              description={t('home.noActiveText')}
            />
          ) : (
            <ul className="flex flex-col gap-2">
              {d.active.map((o) => (
                <li key={o.id}>
                  <OrderCard order={o} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </>
    );
  }

  return (
    <PageBody className="flex max-w-3xl flex-col gap-5 pt-5 pb-6">
      <header>
        <h1 className="font-heading text-2xl font-extrabold">
          {t(`home.greet.${greetingKey(now)}`, { name: firstName })}
        </h1>
        <p className="text-sm text-2 first-letter:uppercase">{dateText}</p>
      </header>

      <button
        type="button"
        onClick={() => {
          setChoosing(true);
        }}
        className={cn(
          'flex h-16 w-full items-center justify-center gap-2 rounded-xl bg-grad-brand font-heading text-lg font-extrabold text-fg-inverse shadow-lg',
          'transition-transform duration-(--dur-fast) active:scale-[0.98] focus-visible:shadow-ring focus-visible:outline-none',
        )}
      >
        <Plus aria-hidden className="size-6" />
        {t('home.newOrder')}
      </button>

      {content}

      <Sheet open={choosing} onOpenChange={setChoosing} side="bottom" title={t('home.newOrder')}>
        <div className="flex flex-col gap-2 pb-4">
          <button
            type="button"
            className={OPTION}
            onClick={() => {
              setChoosing(false);
              void navigate({ to: '/catalog' });
            }}
          >
            <span className={OPTION_ICON}>
              <Icon.JuiceBottle aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t('home.fromProducts')}</span>
              <span className="block text-sm text-2">{t('home.fromProductsText')}</span>
            </span>
          </button>
          <button
            type="button"
            className={OPTION}
            onClick={() => {
              setChoosing(false);
              setPicking(true);
            }}
          >
            <span className={OPTION_ICON}>
              <Store aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t('home.fromShop')}</span>
              <span className="block text-sm text-2">{t('home.fromShopText')}</span>
            </span>
          </button>
        </div>
      </Sheet>
      <ShopPickerSheet
        open={picking}
        onOpenChange={setPicking}
        here={here}
        onPick={startFromShop}
      />
    </PageBody>
  );
}

const OPTION =
  'flex min-h-18 w-full items-center gap-3 rounded-lg border border-border bg-surface p-4 text-left transition-colors duration-(--dur) hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none';
const OPTION_ICON =
  'grid size-12 shrink-0 place-items-center rounded-md bg-primary-soft text-primary [&_svg]:size-6';

function daysAgo(iso: string, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000));
}
