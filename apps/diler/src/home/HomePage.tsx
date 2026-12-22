import { FailedOrdersPanel } from '@barff/core/failed';
// B48: xeshli fayl (assets/, 1 yil kesh) — bosh sahifaga qaytganda rasm darhol.
import juiceA from './hero/juice-400.webp';
import juiceB from './hero/juice2-400.webp';
import { debtListQuery, useAuth, useSession } from '@barff/core';
import { formatMoney, type AgentHome, type OrderSummary } from '@barff/shared';
import {
  EmptyState,
  ErrorState,
  Icon,
  Logo,
  PageBody,
  PageHeaderAccessory,
  Skeleton,
  SkeletonGroup,
  StatusBadge,
  UserAvatar,
  cn,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowUp,
  Banknote,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Gift,
  HandCoins,
  Search,
  Store,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useContext,
  useRef,
  useState,
  type ReactNode,
  type SubmitEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { agentHomeQuery } from '../orders/api';
import { CashTile } from './CashTile';
import { homeDate } from './date';
import { compactMoney, deltaPercent, orderTime, shortWeekday } from './format';

/**
 * Bosh sahifa (B41, mijoz namunasi `docs/design-refs/06` telefon va `07` planshet):
 * sarlavha (logo, qidiruv — planshet, qo'ng'iroqcha, avatar), "Bugungi reja" slayderi,
 * 4 ta ko'rsatkich, "So'nggi buyurtmalar" va planshetda "Savdo dinamikasi".
 */

export function HomePage() {
  const { t, i18n } = useTranslation();
  const session = useSession();
  const home = useQuery(agentHomeQuery(session, null));
  const [now] = useState(() => new Date());

  let body: ReactNode;
  if (home.isPending) {
    body = (
      <SkeletonGroup className="grid gap-4 lg:grid-cols-12">
        <Skeleton className="h-44 rounded-2xl md:h-60 lg:col-span-7" />
        <div className="grid grid-cols-2 gap-3 lg:col-span-5">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-56 rounded-xl lg:col-span-6" />
      </SkeletonGroup>
    );
  } else if (home.isError) {
    body = (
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
    body = (
      <div className="grid gap-4 md:gap-5 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          <HeroSlider data={d} dateText={homeDate(now, i18n.language)} />
        </div>
        <div className="lg:col-span-5">
          <StatTiles data={d} />
        </div>
        <div className="min-w-0 lg:col-span-6">
          <RecentOrders orders={d.active} />
        </div>
        <div className="hidden min-w-0 md:block lg:col-span-6">
          <SalesChart data={d} />
        </div>
      </div>
    );
  }

  return (
    <PageBody className="flex max-w-6xl flex-col gap-5 pt-[max(var(--safe-top),16px)] pb-6 md:pt-[max(var(--safe-top),20px)]">
      <HomeHeader />
      {/* B100: yetkazilmagan buyurtmalar — darhol ko'zga tashlansin. */}
      <FailedOrdersPanel />
      {body}
    </PageBody>
  );
}

/* ------------------------------------------------------------------ sarlavha */

function HomeHeader() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const bell = useContext(PageHeaderAccessory);
  const navigate = useNavigate();
  const [q, setQ] = useState('');

  const search = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = q.trim();
    if (!text) return;
    // Mijozlar sahifasi filtri shu kalitda saqlanadi (ShopsPage `useSessionState`).
    try {
      const raw = sessionStorage.getItem('barff-shops-filter');
      const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      sessionStorage.setItem('barff-shops-filter', JSON.stringify({ ...prev, q: text }));
      sessionStorage.setItem('barff-shops-view', JSON.stringify({ v: 'list' }));
    } catch {
      // private rejim — qidiruv matnisiz ochiladi
    }
    void navigate({ to: '/shops' });
  };

  return (
    <div className="flex items-center gap-3">
      <Logo className="h-12 shrink-0" />
      <form role="search" onSubmit={search} className="mx-auto hidden max-w-xl flex-1 md:block">
        <label className="relative block">
          <span className="sr-only">{t('home.search')}</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-2"
          />
          <input
            type="search"
            value={q}
            enterKeyHint="search"
            autoComplete="off"
            placeholder={t('home.search')}
            onChange={(e) => {
              setQ(e.target.value);
            }}
            className="h-12 w-full rounded-full border border-border bg-surface pr-4 pl-12 text-base text-1 shadow-sm placeholder:text-3 focus-visible:border-primary focus-visible:shadow-ring focus-visible:outline-none"
          />
        </label>
      </form>
      <div className="ml-auto flex shrink-0 items-center gap-1.5 md:ml-0">
        {bell}
        {user ? (
          <Link
            to="/profile"
            aria-label={t('nav.profile')}
            className="flex min-h-11 items-center gap-0.5 rounded-full bg-surface p-1 pr-1.5 shadow-sm focus-visible:shadow-ring focus-visible:outline-none"
          >
            <UserAvatar name={user.fullName} src={user.avatarUrl} className="size-10 text-sm" />
            <ChevronDown aria-hidden className="size-4 text-2" />
          </Link>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ slayder */

/** B91: "Bonuslar" oynasi — alohida bo'lak, kartani bosganda yuklanadi. */
const BonusesSheet = lazy(() => import('./BonusesPage').then((m) => ({ default: m.BonusesSheet })));

function HeroSlider({ data, dateText }: { data: AgentHome; dateText: string }) {
  const { t } = useTranslation();
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [bonusOpen, setBonusOpen] = useState(false);

  const yesterday = data.yesterday?.amount ?? data.week.at(-2) ?? 0;
  const weekTotal =
    data.days.reduce((a, x) => a + x.amount, 0) || data.week.reduce((a, x) => a + x, 0);
  const weekOrders = data.days.reduce((a, x) => a + x.orders, 0);

  const slides = [
    {
      key: 'plan',
      icon: <CalendarDays aria-hidden />,
      title: t('home.plan'),
      sub: dateText,
      value: <MoneyBig value={data.today.amount} />,
      foot: (
        <>
          <Delta value={deltaPercent(data.today.amount, yesterday)} big />
          <span className="text-[13px] font-medium text-plan-card-muted">
            {t('home.yesterday', { amount: formatMoney(yesterday) })}
          </span>
        </>
      ),
      img: juiceA,
    },
    {
      key: 'week',
      icon: <CalendarRange aria-hidden />,
      title: t('home.weekSales'),
      sub: t('home.weekOrders', { count: weekOrders }),
      value: <MoneyBig value={weekTotal} />,
      foot: (
        <span className="text-[13px] font-medium text-plan-card-muted">
          {t('home.todayOrders', { count: data.today.orders })}
        </span>
      ),
      img: juiceB,
    },
    {
      // B89/B91: agent bergan bonuslar — shu oy jami blok va qiymati; bosilsa "Bonuslar" sahifasi.
      key: 'bonus',
      opens: true,
      icon: <Gift aria-hidden />,
      title: t('home.bonuses'),
      sub: t('home.bonusMonth', { count: data.bonus.monthOrders }),
      value: (
        <span
          data-testid="home-bonus"
          className="font-heading text-[34px] leading-none font-extrabold tabular-nums md:text-5xl"
        >
          {t('units.packs', { count: data.bonus.month })}
        </span>
      ),
      foot: (
        <>
          <span
            data-testid="home-bonus-value"
            className="inline-flex min-h-8 items-center rounded-full bg-header-chip px-3 text-[13px] font-bold text-plan-card-fg tabular-nums"
          >
            {t('home.bonusValue', { amount: formatMoney(data.bonus.monthValue) })}
          </span>
          <span className="text-[13px] font-medium text-plan-card-muted">
            {t('home.bonusToday', { count: data.bonus.today })}
          </span>
          <span className="inline-flex items-center gap-0.5 text-[13px] font-bold text-primary dark:text-plan-card-fg">
            {t('home.bonusMore')}
            <ChevronRight aria-hidden className="size-4" />
          </span>
        </>
      ),
      img: juiceB,
    },
    {
      key: 'active',
      icon: <Icon.OrderTimeline aria-hidden />,
      title: t('home.activeNow'),
      sub: t('home.deliveredToday', { count: data.today.delivered }),
      value: (
        <span className="font-heading text-[34px] leading-none font-extrabold tabular-nums md:text-5xl">
          {data.activeCount}
        </span>
      ),
      foot: (
        <Link
          to="/orders"
          className="inline-flex min-h-9 items-center gap-1 rounded-full bg-header-chip px-3 text-[13px] font-bold text-plan-card-fg focus-visible:shadow-ring focus-visible:outline-none"
        >
          {t('home.allOrders')}
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      ),
      img: juiceA,
    },
  ];

  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t('home.plan')}
      className="flex flex-col gap-2.5"
    >
      <div
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
          if (i !== index) setIndex(i);
        }}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-2xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((s, i) => (
          <article
            key={s.key}
            aria-roledescription="slide"
            aria-label={t('home.slide', { n: i + 1, total: slides.length })}
            className="relative w-full shrink-0 snap-center overflow-hidden rounded-2xl bg-plan-card p-5 text-plan-card-fg shadow-md md:min-h-60 md:p-7"
          >
            {'opens' in s ? (
              <button
                type="button"
                aria-label={s.title}
                aria-haspopup="dialog"
                data-testid={`slide-open-${s.key}`}
                onClick={() => {
                  setBonusOpen(true);
                }}
                className="absolute inset-0 z-10 cursor-pointer rounded-2xl focus-visible:shadow-ring focus-visible:outline-none"
              />
            ) : null}
            <img
              src={s.img}
              alt=""
              aria-hidden
              loading={i === 0 ? 'eager' : 'lazy'}
              fetchPriority={i === 0 ? 'high' : 'auto'}
              decoding={i === 0 ? 'sync' : 'async'}
              width={400}
              height={400}
              className="pointer-events-none absolute top-1/2 -right-6 h-[118%] w-auto -translate-y-1/2 object-contain mix-blend-multiply [mask-image:radial-gradient(closest-side,#000_62%,transparent)] dark:mix-blend-normal dark:opacity-90 md:-right-2"
            />
            <div className="relative flex max-w-[64%] flex-col gap-1.5 md:max-w-[58%]">
              <h2 className="flex items-center gap-2 text-[17px] font-bold [&_svg]:size-5 [&_svg]:text-primary dark:[&_svg]:text-plan-card-fg">
                <span className="grid size-7 place-items-center rounded-md bg-header-chip">
                  {s.icon}
                </span>
                {s.title}
              </h2>
              <p className="flex items-center gap-1.5 text-[13px] font-medium text-plan-card-muted first-letter:uppercase">
                {s.sub}
              </p>
              <div className="mt-2">{s.value}</div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">{s.foot}</div>
            </div>
          </article>
        ))}
      </div>
      <div className="flex justify-center gap-1.5" role="group" aria-label={t('home.slides')}>
        {slides.map((s, i) => (
          <button
            key={s.key}
            type="button"
            aria-label={t('home.slide', { n: i + 1, total: slides.length })}
            aria-current={i === index ? 'true' : undefined}
            onClick={() => {
              go(i);
            }}
            className="grid h-6 w-5 cursor-pointer place-items-center focus-visible:shadow-ring focus-visible:outline-none"
          >
            <span
              className={cn(
                'block h-2 rounded-full transition-[width,background-color] duration-(--dur)',
                i === index ? 'w-5 bg-accent-orange' : 'w-2 bg-border-strong',
              )}
            />
          </button>
        ))}
      </div>
      {bonusOpen ? (
        <Suspense fallback={null}>
          <BonusesSheet
            onClose={() => {
              setBonusOpen(false);
            }}
          />
        </Suspense>
      ) : null}
    </section>
  );
}

function MoneyBig({ value }: { value: number }) {
  const { t } = useTranslation();
  const [num] = formatMoney(value).split(/\s+so['‘’]m$/u);
  return (
    <p className="flex items-baseline gap-1.5 font-heading leading-none whitespace-nowrap tabular-nums">
      <span className="text-[30px] font-extrabold tracking-tight whitespace-nowrap min-[400px]:text-[34px] md:text-5xl">
        {num}
      </span>
      <span className="text-lg font-bold md:text-2xl">{t('home.currency')}</span>
    </p>
  );
}

/* ------------------------------------------------------------------ ko'rsatkichlar */

type Tone = 'violet' | 'orange' | 'green';

const TONE: Record<Tone, { tile: string; disc: string; line: string }> = {
  violet: { tile: 'bg-tile-violet', disc: 'bg-grad-primary text-on-primary', line: 'text-primary' },
  orange: { tile: 'bg-tile-orange', disc: 'bg-grad-orange text-on-primary', line: 'text-warning' },
  green: { tile: 'bg-tile-green', disc: 'bg-grad-green text-on-primary', line: 'text-success' },
};

function StatTiles({ data }: { data: AgentHome }) {
  const { t } = useTranslation();
  const y = data.yesterday;
  const avg = data.today.orders > 0 ? Math.round(data.today.amount / data.today.orders) : 0;
  const yAvg = y && y.orders > 0 ? Math.round(y.amount / y.orders) : 0;
  const series = (pick: (x: AgentHome['days'][number]) => number) => data.days.map(pick);
  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-2">
      <CashTile
        tileClass={tileClass('green')}
        disc={<Disc tone="green" icon={<Banknote aria-hidden />} />}
      />
      <DebtTile />
      <StatTile
        tone="violet"
        icon={<Check aria-hidden />}
        label={t('home.tileDone')}
        value={String(data.today.delivered)}
        delta={deltaPercent(data.today.delivered, y?.delivered ?? 0)}
        series={series((x) => x.delivered)}
      />
      <StatTile
        tone="green"
        icon={<Clock3 aria-hidden />}
        label={t('home.tileAvg')}
        value={formatMoney(avg)}
        delta={deltaPercent(avg, yAvg)}
        series={series((x) => (x.orders > 0 ? x.amount / x.orders : 0))}
        small
      />
    </ul>
  );
}

function StatTile({
  tone,
  icon,
  label,
  value,
  delta,
  series,
  small = false,
  to,
  hint,
}: {
  tone: Tone;
  icon: ReactNode;
  label: string;
  value: string;
  delta: number | null;
  series: readonly number[];
  small?: boolean;
  /** B57: plitka havola bo'lsa (Qarzlar). */
  to?: string;
  hint?: string | undefined;
}) {
  const c = TONE[tone];
  const cls = tileClass(tone);
  const content = (
    <>
      <Disc tone={tone} icon={icon} />
      <div className="relative min-w-0 flex-1 lg:pb-2">
        <p className="text-[13px] leading-tight font-medium text-2">{label}</p>
        <p
          className={cn(
            'mt-1 font-heading leading-tight font-extrabold text-1 tabular-nums',
            small ? 'text-[15px]' : 'text-[22px]',
          )}
        >
          {value}
        </p>
        <Delta value={delta} />
        {hint ? <p className="mt-1 text-[13px] font-medium text-2">{hint}</p> : null}
      </div>
      <Sparkline
        values={series}
        className={cn(
          'pointer-events-none absolute right-3 bottom-3 hidden h-10 w-[34%] lg:block',
          c.line,
        )}
      />
    </>
  );
  return to ? (
    <li className="flex">
      <Link
        to={to}
        className={cn(
          cls,
          'flex-1 transition-transform focus-visible:shadow-ring focus-visible:outline-none active:scale-[0.98]',
        )}
      >
        {content}
      </Link>
    </li>
  ) : (
    <li className={cls}>{content}</li>
  );
}

function tileClass(tone: Tone): string {
  return cn(
    'relative flex min-h-28 items-start gap-3 overflow-hidden rounded-xl border border-border/70 p-3.5 shadow-sm',
    TONE[tone].tile,
  );
}

function Disc({ tone, icon }: { tone: Tone; icon: ReactNode }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-11 shrink-0 place-items-center rounded-full shadow-md ring-4 ring-surface/70 [&_svg]:size-5.5 [&_svg]:stroke-[2.5]',
        TONE[tone].disc,
      )}
    >
      {icon}
    </span>
  );
}

/** B57: "Yangi mijozlar" o'rniga — qarzlar (jami summa, qarzdorlar soni), bosilsa ro'yxat. */
function DebtTile() {
  const { t, i18n } = useTranslation();
  const session = useSession();
  const q = useQuery(debtListQuery(session, 'all', ''));
  return (
    <StatTile
      tone="orange"
      icon={<HandCoins aria-hidden />}
      label={t('debts.tile')}
      value={q.data ? compactMoney(q.data.totalDebt, i18n.language) : '—'}
      delta={null}
      series={[]}
      to="/debts"
      hint={q.data ? t('debts.tileHint', { count: q.data.count }) : undefined}
    />
  );
}

function Delta({ value, big = false }: { value: number | null; big?: boolean }) {
  const { t } = useTranslation();
  if (value === null) return null;
  const up = value >= 0;
  return (
    <span
      className={cn(
        'mt-1 inline-flex items-center gap-0.5 font-bold tabular-nums',
        up ? 'text-success' : 'text-danger',
        big ? 'text-[17px] [&_svg]:size-4.5' : 'text-[13px] [&_svg]:size-3.5',
      )}
    >
      {up ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
      {up ? '+' : '−'}
      {Math.abs(value)}%<span className="sr-only"> {t('home.vsYesterday')}</span>
    </span>
  );
}

/** Kichik grafik (planshet plitkalarida). */
function Sparkline({ values, className }: { values: readonly number[]; className?: string }) {
  if (values.length < 2 || values.every((v) => v === 0)) return null;
  const max = Math.max(...values);
  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * 100,
    36 - (max > 0 ? (v / max) * 30 : 0) - 3,
  ]);
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${String(x)},${String(y)}`).join(' ');
  const last = pts.at(-1) ?? [100, 3];
  return (
    <svg viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden className={className}>
      <path d={`${line} L100,36 L0,36 Z`} className="fill-current opacity-15" />
      <path
        d={line}
        fill="none"
        className="stroke-current"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={last[0]} cy={last[1]} r={2.5} className="fill-current" />
    </svg>
  );
}

/* ------------------------------------------------------------------ so'nggi buyurtmalar */

function RecentOrders({ orders }: { orders: readonly OrderSummary[] }) {
  const { t } = useTranslation();
  return (
    <section className="flex h-full flex-col gap-2.5 md:rounded-2xl md:border md:border-border/70 md:bg-surface md:p-4 md:shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-xl font-extrabold">{t('home.recent')}</h2>
        <Link
          to="/orders"
          className="-mr-2 inline-flex min-h-11 items-center gap-1 rounded-sm px-2 text-[15px] font-semibold text-link focus-visible:shadow-ring focus-visible:outline-none"
        >
          {t('home.allLink')}
          <ChevronRight aria-hidden className="size-4.5" />
        </Link>
      </div>
      {orders.length === 0 ? (
        <EmptyState
          icon={<Icon.OrderTimeline aria-hidden />}
          title={t('home.noActive')}
          description={t('home.noActiveText')}
        />
      ) : (
        <ul className="stagger flex flex-col gap-2">
          {orders.slice(0, 5).map((o, i) => (
            <li key={o.id}>
              <RecentRow order={o} tone={i % 3 === 1 ? 'orange' : 'violet'} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RecentRow({ order, tone }: { order: OrderSummary; tone: Tone }) {
  return (
    <Link
      to="/orders/$id"
      params={{ id: order.id }}
      className="flex min-h-16 items-center gap-3 rounded-xl border border-border/60 bg-surface px-3 py-2.5 shadow-sm transition-colors duration-(--dur) hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
    >
      <span
        aria-hidden
        className={cn(
          'grid size-11 shrink-0 place-items-center rounded-lg [&_svg]:size-5.5',
          tone === 'orange' ? 'bg-grad-orange text-on-primary' : 'bg-primary-soft text-primary',
        )}
      >
        <Store />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-1">{order.shopName}</span>
        <span className="block truncate text-[13px] text-2 tabular-nums">
          {formatMoney(order.total)} • {orderTime(order.createdAt)}
        </span>
      </span>
      <StatusBadge status={order.status} size="sm" className="shrink-0" />
      <ChevronRight aria-hidden className="size-5 shrink-0 text-3" />
    </Link>
  );
}

/* ------------------------------------------------------------------ savdo dinamikasi */

function SalesChart({ data }: { data: AgentHome }) {
  const { t, i18n } = useTranslation();
  const days =
    data.days.length > 0 ? data.days : data.week.map((amount, i) => ({ date: String(i), amount }));
  const values = days.map((d) => d.amount);
  const max = Math.max(1, ...values);
  const top = niceTop(max);
  const W = 560;
  const H = 200;
  const L = 44;
  const B = 28;
  const x = (i: number) => L + 8 + (i / Math.max(1, days.length - 1)) * (W - L - 40);
  const y = (v: number) => 12 + (1 - v / top) * (H - B - 12);
  const peak = values.indexOf(Math.max(...values));
  const line = smooth(values.map((v, i) => [x(i), y(v)] as const));
  const ticks = [0, top / 3, (2 * top) / 3, top];
  return (
    <section className="flex h-full flex-col gap-2 rounded-2xl border border-border/70 bg-surface p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-xl font-extrabold">{t('home.dynamics')}</h2>
        <span className="inline-flex items-center gap-1 text-[15px] font-semibold text-2">
          {t('home.days7')}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${String(W)} ${String(H)}`}
        role="img"
        aria-label={t('home.weekChart')}
        className="w-full text-primary"
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - 8} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className="fill-fg-muted text-[11px]">
              {compactMoney(v, i18n.language)}
            </text>
          </g>
        ))}
        <path
          d={`${line} L${String(x(days.length - 1))},${String(y(0))} L${String(x(0))},${String(y(0))} Z`}
          className="fill-current opacity-15"
        />
        <path
          d={line}
          fill="none"
          className="stroke-current"
          strokeWidth={3}
          strokeLinecap="round"
        />
        {peak >= 0 && values[peak] ? (
          <line
            x1={x(peak)}
            x2={x(peak)}
            y1={y(values[peak])}
            y2={y(0)}
            className="stroke-current"
            strokeDasharray="4 4"
            strokeWidth={1.5}
          />
        ) : null}
        {values.map((v, i) => (
          <circle
            key={i}
            cx={x(i)}
            cy={y(v)}
            r={5}
            className="fill-surface stroke-current"
            strokeWidth={2.5}
          />
        ))}
        {days.map((d, i) => (
          <text
            key={d.date}
            x={x(i)}
            y={H - 6}
            textAnchor="middle"
            className="fill-fg-muted text-[11px]"
          >
            {shortWeekday(d.date, i18n.language)}
          </text>
        ))}
        {peak >= 0 && values[peak] ? (
          <g
            transform={`translate(${String(Math.min(Math.max(x(peak), L + 50), W - 60))},${String(Math.max(y(values[peak]) - 30, 4))})`}
          >
            <rect
              x={-52}
              y={0}
              width={104}
              height={24}
              rx={12}
              className="fill-surface stroke-border"
            />
            <text x={0} y={16} textAnchor="middle" className="fill-fg text-[12px] font-bold">
              {compactMoney(values[peak], i18n.language)} {t('home.currency')}
            </text>
          </g>
        ) : null}
      </svg>
    </section>
  );
}

/** Grafik yuqori chegarasi: 1, 2, 5 × 10ⁿ. */
function niceTop(max: number): number {
  const p = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 1.5, 2, 3, 5, 10]) if (m * p >= max) return m * p;
  return 10 * p;
}

/** Silliq egri chiziq (Catmull-Rom → Bezier). */
function smooth(pts: readonly (readonly [number, number])[]): string {
  if (pts.length === 0) return '';
  let d = `M${String(pts[0]?.[0])},${String(pts[0]?.[1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    if (!p0 || !p1 || !p2 || !p3) continue;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${String(c1[0])},${String(c1[1])} ${String(c2[0])},${String(c2[1])} ${String(p2[0])},${String(p2[1])}`;
  }
  return d;
}
