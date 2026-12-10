import { useAuth, useOnline, useSession } from '@barff/core';
import { formatDistance, type Shop } from '@barff/shared';
import {
  EmptyState,
  ErrorState,
  Icon,
  Logo,
  Money,
  PageBody,
  PageHeaderAccessory,
  Sheet,
  Skeleton,
  SkeletonGroup,
  actionTileClass,
  cn,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowRight,
  ChartColumnIncreasing,
  ChevronRight,
  ClipboardList,
  MapPin,
  ShoppingCart,
  Store,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useContext, useState } from 'react';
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
  const online = useOnline();
  const bell = useContext(PageHeaderAccessory);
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
        <Skeleton className="h-36 rounded-xl" />
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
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
        {d.nearby.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h2 className="font-heading text-[17px] font-extrabold">{t('home.nearby')}</h2>
            <ul className="stagger flex flex-col gap-2">
              {d.nearby.map((shop) => (
                <li key={shop.id}>
                  <button
                    type="button"
                    onClick={() => {
                      startFromShop(shop);
                    }}
                    className="flex min-h-16 w-full items-center gap-3 rounded-lg border border-border/60 bg-surface p-3 text-left shadow-sm transition-colors duration-(--dur) hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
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
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-[17px] font-extrabold">
              {t('home.active')} {d.activeCount > 0 ? `(${String(d.activeCount)})` : ''}
            </h2>
            {d.activeCount > 0 ? (
              <Link
                to="/orders"
                className="-mr-2 inline-flex min-h-11 items-center gap-1 rounded-sm px-2 text-sm font-bold text-primary focus-visible:shadow-ring focus-visible:outline-none"
              >
                {t('home.all')}
                <ArrowRight aria-hidden className="size-4" />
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
            <ul className="stagger flex flex-col gap-2">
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
      <div className="-mb-1 flex items-center justify-between gap-3">
        <Logo className="h-12" />
        {bell}
      </div>

      <Link
        to="/profile"
        className="flex items-center gap-3.5 rounded-lg border border-border/60 bg-surface p-3.5 shadow-md transition-colors duration-(--dur) hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
      >
        <span
          aria-hidden
          className="grid size-14 shrink-0 place-items-center rounded-full bg-grad-green font-heading text-lg text-on-tile ring-4 ring-primary-soft"
        >
          {initials(user?.fullName ?? '')}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-heading text-[17px] font-extrabold">
            {t(`home.greet.${greetingKey(now)}`, { name: firstName })}
          </span>
          <span className="block truncate text-sm text-3 first-letter:uppercase">
            {user ? `${t(`roles.${user.role}`)} · ${dateText}` : dateText}
          </span>
        </span>
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold',
            online ? 'bg-primary-soft text-primary' : 'bg-surface-2 text-3',
          )}
        >
          <i
            aria-hidden
            className={cn('size-2 rounded-full bg-current', online && 'animate-pulse-dot')}
          />
          {online ? t('home.online') : t('home.offline')}
        </span>
        <ChevronRight aria-hidden className="-ml-1 size-5 shrink-0 text-3" />
      </Link>

      {home.data ? (
        <SalesCard
          amount={home.data.today.amount}
          orders={home.data.today.orders}
          newShops={home.data.today.newShops}
          week={home.data.week}
        />
      ) : home.isPending ? (
        // Joy oldindan band — karta kelganda tugmalar pastga sakramaydi (CLS ≤ 0,05, docs/15 §C).
        <Skeleton className="h-34 rounded-xl" />
      ) : null}

      <nav aria-label={t('nav.home')} className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setChoosing(true);
          }}
          className={actionTileClass('green')}
        >
          <ShoppingCart aria-hidden />
          {t('home.newOrder')}
        </button>
        <Link to="/shops" className={actionTileClass('blue')}>
          <MapPin aria-hidden />
          {t('home.myShops')}
        </Link>
        <Link to="/stats" className={actionTileClass('purple')}>
          <ChartColumnIncreasing aria-hidden />
          {t('home.stats')}
        </Link>
        <Link to="/orders" className={actionTileClass('orange')}>
          <ClipboardList aria-hidden />
          {t('home.myOrders')}
        </Link>
      </nav>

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
  'grid size-12 shrink-0 place-items-center rounded-md bg-grad-green text-on-tile shadow-glow-green [&_svg]:size-6';

function initials(name: string): string {
  const parts = name
    .replace(/^MOCK\s+/, '')
    .split(/\s+/)
    .filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

/** "Bugungi savdo" — to'q yashil brend kartasi + oxirgi 7 kun ustunchalari (namuna dizayn). */
function SalesCard({
  amount,
  orders,
  newShops,
  week,
}: {
  amount: number;
  orders: number;
  newShops: number;
  week: readonly number[];
}) {
  const { t } = useTranslation();
  const yesterday = week.length >= 2 ? (week[week.length - 2] ?? 0) : 0;
  const delta = yesterday > 0 ? Math.round(((amount - yesterday) / yesterday) * 100) : null;
  const max = Math.max(1, ...week);
  return (
    <section
      aria-label={t('home.todaySales')}
      className="relative overflow-hidden rounded-xl border border-fg-inverse/25 bg-grad-brand p-5 text-on-tile shadow-glow-green"
    >
      {/* Yorug'lik akslari: yuqorida shisha yaltirog'i, o'ngda neon "shar". */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-linear-to-b from-fg-inverse/18 to-transparent"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute -top-16 -right-12 size-44 rounded-full bg-neon/20 blur-2xl"
      />
      <div className="relative flex items-start justify-between gap-3">
        <h2 className="text-[15px] font-semibold opacity-90">{t('home.todaySales')}</h2>
        {delta !== null ? (
          <span
            title={t('home.vsYesterday')}
            className="inline-flex items-center gap-1 rounded-full bg-fg-inverse/18 px-2 py-0.5 text-[13px] font-bold [&_svg]:size-3.5"
          >
            {delta >= 0 ? <TrendingUp aria-hidden /> : <TrendingDown aria-hidden />}
            {delta >= 0 ? '+' : ''}
            {delta}%<span className="sr-only"> {t('home.vsYesterday')}</span>
          </span>
        ) : null}
      </div>
      <p className="relative mt-1 font-heading text-[30px] leading-9 font-extrabold tracking-tight tabular-nums">
        <Money value={amount} animate />
      </p>
      <div className="relative mt-2 flex items-end justify-between gap-3">
        <p className="min-w-0 text-[13px] font-medium opacity-90">
          {t('home.summary', { orders, shops: newShops })}
        </p>
        {week.length > 0 ? (
          <div
            role="img"
            aria-label={t('home.weekChart')}
            className="flex h-12 shrink-0 items-end gap-1.5"
          >
            {week.map((v, i) => (
              <span
                key={i}
                className={cn(
                  'w-2.5 rounded-full',
                  i === week.length - 1
                    ? 'bg-fg-inverse shadow-[0_0_12px_rgb(255_255_255/0.6)]'
                    : 'bg-fg-inverse/45',
                )}
                style={{ height: `${String(Math.max(14, Math.round((v / max) * 100)))}%` }}
              />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function daysAgo(iso: string, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000));
}
