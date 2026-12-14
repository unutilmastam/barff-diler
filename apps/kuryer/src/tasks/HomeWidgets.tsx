import { formatMoney, type CourierTask, type CourierTasks } from '@barff/shared';
import { Card, MapView, Money, StatCard, buttonClass, cn, type MapViewLabels } from '@barff/ui';
import { Link } from '@tanstack/react-router';
import {
  ArrowRight,
  ChartColumn,
  CircleCheck,
  Package,
  Route as RouteIcon,
  TrendingDown,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { kmText } from './format';

const MAPS_KEY: string | undefined = import.meta.env.VITE_YANDEX_MAPS_KEY?.trim()
  ? import.meta.env.VITE_YANDEX_MAPS_KEY
  : undefined;

interface LatLng {
  lat: number;
  lng: number;
}

const arrow = (
  <span className="grid size-8 place-items-center rounded-full bg-surface-2 text-primary">
    <ArrowRight aria-hidden className="size-4" />
  </span>
);

/** B29 (namuna): 2×2 ko'rsatkichlar — yangi, bugun yetkazilgan, qo'ldagi naqd, yo'lda. */
export function CourierStats({ data }: { data: CourierTasks }) {
  const { t } = useTranslation();
  const assigned = data.items.filter((x) => x.status === 'ASSIGNED').length;
  const onTheWay = data.items.filter((x) => x.status === 'ON_THE_WAY').length;
  const today = data.week.at(-1)?.delivered ?? 0;
  return (
    <div className="grid grid-cols-2 gap-3" data-testid="courier-stats">
      <a href="#tasks" className="rounded-lg focus-visible:shadow-ring focus-visible:outline-none">
        <StatCard
          className="h-full"
          label={t('courier.home.newTasks')}
          value={assigned}
          icon={<Package />}
          tone="primary"
          trailing={arrow}
        />
      </a>
      <Link
        to="/history"
        className="rounded-lg focus-visible:shadow-ring focus-visible:outline-none"
      >
        <StatCard
          className="h-full"
          label={t('courier.home.deliveredToday')}
          value={today}
          icon={<CircleCheck />}
          tone="done"
          trailing={arrow}
        />
      </Link>
      <Link to="/cash" className="rounded-lg focus-visible:shadow-ring focus-visible:outline-none">
        <StatCard
          className="h-full"
          label={t('courier.home.cash')}
          value={<Money value={data.cashOnHand} short />}
          icon={<Wallet />}
          tone="confirmed"
          trailing={arrow}
        />
      </Link>
      <StatCard
        className="h-full"
        label={t('courier.home.onTheWay')}
        value={onTheWay}
        icon={<Truck />}
        tone="warning"
      />
    </div>
  );
}

/** "Mening marshrutim": joriy (yo'ldagi yoki birinchi) topshiriq — xarita, masofa, tugma. */
export function RouteCard({
  task,
  me,
  distanceM,
}: {
  task: CourierTask;
  me: LatLng | null;
  distanceM: number | null;
}) {
  const { t } = useTranslation();
  const point = task.lat !== null && task.lng !== null ? { lat: task.lat, lng: task.lng } : null;
  const labels: Partial<MapViewLabels> = {
    unavailableTitle: t('shops.map.unavailableTitle'),
    noKeyText: t('shops.map.noKeyText'),
    failedText: t('shops.map.failedText'),
    retry: t('common.retry'),
  };
  const thumb = task.thumbs[0];
  const number = `#${task.number.replace(/^[A-Z]+-/, '')}`;
  const onTheWay = task.status === 'ON_THE_WAY';
  return (
    <Card padding="md" className="flex flex-col gap-3" data-testid="route-card">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-heading text-base font-bold">
          <RouteIcon aria-hidden className="size-5 text-primary" />
          {t('courier.home.route')}
        </h2>
        <a
          href="#tasks"
          className="inline-flex items-center gap-1 text-sm font-semibold text-primary"
        >
          {t('courier.home.all')}
          <ArrowRight aria-hidden className="size-4" />
        </a>
      </div>
      {point ? (
        <div className="relative">
          <MapView
            apiKey={MAPS_KEY}
            center={point}
            zoom={14}
            interactive={false}
            markers={[{ id: task.id, ...point, label: task.shopName }]}
            me={me}
            lines={
              me
                ? [
                    {
                      id: 'route',
                      points: [
                        [me.lat, me.lng],
                        [point.lat, point.lng],
                      ],
                      dashed: true,
                    },
                  ]
                : undefined
            }
            fitMarkers={Boolean(me)}
            labels={labels}
            className="h-40"
          />
          {distanceM !== null ? (
            <span className="absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-md bg-surface px-3 py-1.5 text-sm font-semibold shadow-md">
              <RouteIcon aria-hidden className="size-4 text-primary" />
              {kmText(distanceM)}
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="flex items-center gap-3">
        {thumb ? (
          <img
            src={thumb}
            alt=""
            className="size-14 shrink-0 rounded-md bg-surface-2 object-contain p-1"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <span className="grid size-14 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">
            <Package aria-hidden className="size-6" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-heading font-bold">{task.shopName}</p>
          <p className="truncate text-sm text-2">{number}</p>
        </div>
        <Link
          to={onTheWay ? '/task/$id/deliver' : '/task/$id'}
          params={{ id: task.id }}
          className={cn(buttonClass(onTheWay ? 'primary' : 'soft', 'md'), 'shrink-0')}
        >
          {onTheWay ? t('courier.home.confirm') : t('courier.home.open')}
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
    </Card>
  );
}

/** Hafta kuni qisqa nomi (Toshkent kuni — `YYYY-MM-DD`). */
function weekday(date: string, names: readonly string[]): string {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return names[d] ?? '';
}

/** "Kunlik statistika": 7 kunlik yetkazishlar ustunlari + bugungi naqd (kechagiga nisbatan). */
export function WeekStats({ week }: { week: CourierTasks['week'] }) {
  const { t } = useTranslation();
  if (week.length === 0) return null;
  const names = t('courier.home.weekdays').split(',');
  const max = Math.max(1, ...week.map((d) => d.delivered));
  const today = week.at(-1);
  const yesterday = week.at(-2);
  const delta =
    today && yesterday && yesterday.cash > 0
      ? Math.round(((today.cash - yesterday.cash) / yesterday.cash) * 100)
      : null;
  return (
    <Card padding="md" className="flex flex-col gap-3" data-testid="week-stats">
      <h2 className="flex items-center gap-2 font-heading text-base font-bold">
        <ChartColumn aria-hidden className="size-5 text-primary" />
        {t('courier.home.stats')}
      </h2>
      <div className="flex items-stretch gap-3">
        <ol
          className="flex min-w-0 flex-1 items-end justify-between gap-1.5 rounded-md bg-surface-2 px-2 pt-3 pb-2"
          aria-label={t('courier.home.stats')}
        >
          {week.map((d, i) => (
            <li key={d.date} className="flex flex-1 flex-col items-center gap-1">
              <span
                aria-hidden
                className={cn(
                  'w-full max-w-5 rounded-t-sm',
                  i === week.length - 1 ? 'bg-primary' : 'bg-primary/45',
                )}
                style={{ height: `${String(8 + (d.delivered / max) * 64)}px` }}
              />
              <span className="text-[11px] text-3">{weekday(d.date, names)}</span>
              <span className="sr-only">
                {t('courier.home.deliveredCount', { count: d.delivered })}
              </span>
            </li>
          ))}
        </ol>
        <div className="flex w-36 shrink-0 flex-col justify-center gap-1 rounded-md bg-primary-soft p-3">
          <span className="text-xs font-medium text-2">{t('courier.home.todayCash')}</span>
          <span className="figure text-lg leading-tight text-1">
            {formatMoney(today?.cash ?? 0)}
          </span>
          {delta !== null ? (
            <span
              className={cn(
                'inline-flex items-center gap-1 text-xs font-bold',
                delta < 0 ? 'text-danger' : 'text-success',
              )}
            >
              {delta < 0 ? (
                <TrendingDown aria-hidden className="size-3.5" />
              ) : (
                <TrendingUp aria-hidden className="size-3.5" />
              )}
              {`${delta > 0 ? '+' : ''}${String(delta)}%`}
            </span>
          ) : (
            <span className="text-xs text-3">
              {t('courier.home.deliveredCount', { count: today?.delivered ?? 0 })}
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}
