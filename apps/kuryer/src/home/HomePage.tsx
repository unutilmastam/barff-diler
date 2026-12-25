import { errorMessage, useSession } from '@barff/core';
import { distanceMeters, type CourierTask, type CourierTasks } from '@barff/shared';
import {
  ConfirmDialog,
  ErrorState,
  Logo,
  MapView,
  Money,
  NavigatorInstallDialog,
  PageBody,
  PageHeader,
  Skeleton,
  SkeletonGroup,
  buttonClass,
  cn,
  openNavigation,
  tileToneClass,
  toast,
  type MapViewLabels,
  type TileTone,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowRight,
  Box,
  ChevronRight,
  CircleCheck,
  Clock3,
  MapPin,
  Navigation,
  Send,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { currentGeo, dailyGoal, tasksQuery } from '../tasks/api';
import { kmText } from '../tasks/format';
import { useCourierTransition } from '../tasks/hooks';
import { unlockSound } from '../tasks/sound';
import { isActive, todayStats } from './stats';
import { Trophy } from './Trophy';

const MAPS_KEY: string | undefined = import.meta.env.VITE_YANDEX_MAPS_KEY?.trim()
  ? import.meta.env.VITE_YANDEX_MAPS_KEY
  : undefined;

interface LatLng {
  lat: number;
  lng: number;
}

const pointOf = (t: CourierTask): LatLng | null =>
  t.lat !== null && t.lng !== null ? { lat: t.lat, lng: t.lng } : null;

const HALO: Record<TileTone, string> = {
  blue: 'ring-3 ring-primary-soft',
  green: 'ring-3 ring-success-soft',
  purple: 'ring-3 ring-purple-soft',
  orange: 'ring-3 ring-warning-soft',
  red: 'ring-3 ring-danger-soft',
  teal: 'ring-3 ring-cyan-soft',
};

function StatTile({
  icon,
  tone,
  value,
  label,
}: {
  icon: ReactNode;
  tone: TileTone;
  value: number;
  label: string;
}) {
  // B33: ixcham — ikonka va son bir qatorda, nom ostida (balandligi ~80px).
  return (
    <div className="k-card flex min-w-0 flex-col gap-1.5 rounded-2xl border border-border/70 bg-surface p-3 shadow-sm">
      <div className="flex items-center gap-2">
        <span
          data-tone={tone}
          className={cn(
            'ui-nicon grid size-8 shrink-0 place-items-center rounded-full [&_svg]:size-4',
            tileToneClass[tone],
            HALO[tone],
          )}
        >
          {icon}
        </span>
        <span className="figure text-xl leading-none text-1">{value}</span>
      </div>
      <span className="line-clamp-2 text-xs leading-tight text-2">{label}</span>
    </div>
  );
}

/** "Bugungi maqsad" — binafsha karta, progress, kubok (namuna). */
function GoalCard({ delivered, goal }: { delivered: number; goal: number }) {
  const { t } = useTranslation();
  const pct = goal > 0 ? Math.min(100, Math.round((delivered / goal) * 100)) : 0;
  const done = goal > 0 && delivered >= goal;
  // B33: ixcham — sarlavha va kubok bir qatorda, progress va "Batafsil" bir qatorda.
  return (
    <section
      aria-label={t('courier.app.goal')}
      className="relative overflow-hidden rounded-3xl bg-goal-card px-4 pt-3.5 pb-3 text-goal-card-fg shadow-primary"
      data-testid="goal-card"
    >
      <Trophy className="pointer-events-none absolute top-1.5 right-2 h-18 w-16" />
      <p className="text-[13px] text-goal-card-muted">{t('courier.app.goal')}</p>
      <p className="font-heading text-lg leading-snug font-bold">
        {t('courier.app.goalCount', { count: goal })}
      </p>
      <div className="mt-1.5 flex items-center gap-3">
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={goal}
          aria-valuenow={Math.min(delivered, goal)}
          aria-label={t('courier.app.goal')}
          className="h-2 flex-1 overflow-hidden rounded-full bg-goal-track"
        >
          <div
            className="h-full rounded-full bg-goal-bar transition-[width] duration-(--dur)"
            style={{ width: `${String(pct)}%` }}
          />
        </div>
        <span className="figure shrink-0 text-sm">
          {delivered} / {goal}
        </span>
        <Link
          to="/stats"
          aria-label={done ? t('courier.app.goalDone') : t('courier.app.details')}
          title={done ? t('courier.app.goalDone') : t('courier.app.details')}
          className="grid size-11 shrink-0 place-items-center rounded-full focus-visible:shadow-ring focus-visible:outline-none"
        >
          <span className="grid size-8 place-items-center rounded-full bg-goal-track">
            <ChevronRight aria-hidden className="size-4.5" />
          </span>
        </Link>
      </div>
    </section>
  );
}

const ROUTE_MARGIN = [72, 56, 44, 40] as const;

/** Marshrut xaritasi: men → manzil (uzuq emas, to'q chiziq), masofa, navigator tugmasi. */
function RouteMap({ task, me }: { task: CourierTask | null; me: LatLng | null }) {
  const { t } = useTranslation();
  const [missing, setMissing] = useState(false);
  const point = task ? pointOf(task) : null;
  if (!point && !me) return null;
  const dist = point && me ? distanceMeters(me, point) : null;
  const center =
    point && me
      ? { lat: (point.lat + me.lat) / 2, lng: (point.lng + me.lng) / 2 }
      : (point ?? me ?? { lat: 0, lng: 0 });
  const labels: Partial<MapViewLabels> = {
    unavailableTitle: t('shops.map.unavailableTitle'),
    noKeyText: t('shops.map.noKeyText'),
    failedText: t('shops.map.failedText'),
    retry: t('common.retry'),
  };
  return (
    <div
      className="relative overflow-hidden rounded-3xl border border-border/70 shadow-sm"
      data-testid="route-map"
    >
      <MapView
        apiKey={MAPS_KEY}
        center={center}
        zoom={15}
        // B56: men va manzil (butun chiziq) doim xarita ichida; tepada — masofa yorlig'i va
        // marker pini, o'ngda pastda — navigator tugmasi uchun joy.
        {...(point && me ? { fit: { points: [me, point], margin: ROUTE_MARGIN } } : {})}
        interactive={false}
        markers={
          point && task
            ? [{ id: task.id, ...point, label: task.shopName, tone: 'primary', size: 3 }]
            : []
        }
        me={me}
        lines={
          point && me
            ? [
                {
                  id: 'route',
                  points: [
                    [me.lat, me.lng],
                    [point.lat, point.lng],
                  ],
                  tone: 'primary',
                  width: 5,
                  // B60: yo'l bo'ylab; bo'lmasa — yumshoq yoy.
                  road: true,
                },
              ]
            : undefined
        }
        labels={labels}
        className="h-52"
      />
      {dist !== null ? (
        <span className="absolute top-4 right-16 z-10 rounded-xl bg-surface px-3 py-1.5 text-[15px] font-bold text-1 shadow-md">
          {t('courier.distance', { km: kmText(dist) })}
        </span>
      ) : null}
      {point ? (
        <button
          type="button"
          aria-label={t('courier.app.navigate')}
          onClick={() => {
            openNavigation({ lat: point.lat, lon: point.lng }, 'navigator', {
              onMissing: () => {
                setMissing(true);
              },
            });
          }}
          className="absolute right-3 bottom-3 z-10 grid size-12 place-items-center rounded-2xl bg-surface text-1 shadow-md focus-visible:shadow-ring focus-visible:outline-none"
        >
          <Navigation aria-hidden className="size-5.5 fill-current" />
        </button>
      ) : null}
      <NavigatorInstallDialog open={missing} onOpenChange={setMissing} />
    </div>
  );
}

/** "Yangi buyurtma" kartasi: qabul qilish / rad etish; yo'q bo'lsa — joriy buyurtma. */
function OrderCard({
  task,
  me,
  data,
}: {
  task: CourierTask;
  me: LatLng | null;
  data: CourierTasks;
}) {
  const { t } = useTranslation();
  const move = useCourierTransition();
  const point = pointOf(task);
  const dist = point && me ? distanceMeters(me, point) : null;
  const order = { id: task.id, version: task.version, number: task.number };
  const offDuty = data.courierStatus === 'OFF';

  const accept = () => {
    unlockSound();
    if (offDuty) {
      toast.error(t('courier.status.needOnDuty'));
      return;
    }
    move.mutate(
      { order, body: { to: data.config.acceptIsDeparture ? 'ON_THE_WAY' : 'ACCEPTED' } },
      {
        onSuccess: (res) => {
          if (res === 'sent') toast.success(t('courier.app.accepted'));
        },
      },
    );
  };
  const reject = async () => {
    try {
      await move.mutateAsync({ order, body: { to: 'READY' }, skipGeo: true });
      toast.success(t('courier.app.rejected'));
    } catch (e) {
      toast.error(errorMessage(t, e));
      throw e;
    }
  };

  return (
    <div
      className="flex flex-col gap-4 rounded-3xl border border-border/70 bg-surface p-4 shadow-sm"
      data-testid="order-card"
    >
      <Link
        to="/task/$id"
        params={{ id: task.id }}
        className="flex items-start gap-3 rounded-xl focus-visible:shadow-ring focus-visible:outline-none"
      >
        <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
          <Box aria-hidden className="size-8" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className="truncate font-heading text-[17px] font-bold text-1">
              #{task.number.replace(/^[A-Z]+-/, '')}
            </span>
            <span className="shrink-0 rounded-lg bg-primary-soft px-2.5 py-1 text-sm font-bold text-link">
              <Money value={task.total} />
            </span>
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2">
            <span className="truncate text-[15px] text-2">{task.shopName}</span>
            {dist !== null ? (
              <span className="shrink-0 text-[15px] font-semibold text-1">
                {t('courier.distance', { km: kmText(dist) })}
              </span>
            ) : null}
          </span>
          <span className="mt-1 flex items-start gap-1 text-sm text-2">
            <MapPin aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span className="line-clamp-2">{task.addressText}</span>
          </span>
        </span>
      </Link>

      {task.status === 'ASSIGNED' ? (
        <div className="grid grid-cols-[1fr_1.35fr] gap-3">
          <ConfirmDialog
            title={t('courier.app.rejectTitle')}
            description={t('courier.app.rejectText')}
            confirmLabel={t('courier.app.reject')}
            tone="danger"
            onConfirm={reject}
            trigger={
              <button
                type="button"
                disabled={move.isPending}
                className={cn(
                  buttonClass('secondary', 'lg', true),
                  'border-transparent bg-surface-2 shadow-none',
                )}
              >
                <X aria-hidden className="size-5" />
                {t('courier.app.reject')}
              </button>
            }
          />
          <button
            type="button"
            onClick={accept}
            disabled={move.isPending}
            className={buttonClass('primary', 'lg', true)}
          >
            <Send aria-hidden className="size-5 fill-current" />
            {t('courier.app.accept')}
          </button>
        </div>
      ) : (
        <Link
          to={task.status === 'ON_THE_WAY' ? '/task/$id/deliver' : '/task/$id'}
          params={{ id: task.id }}
          className={buttonClass('primary', 'lg', true)}
        >
          {task.status === 'ON_THE_WAY' ? t('courier.app.deliver') : t('courier.app.open')}
          <ArrowRight aria-hidden className="size-5" />
        </Link>
      )}
    </div>
  );
}

function HomeSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-3">
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-20 rounded-2xl" />
        <Skeleton className="h-20 rounded-2xl" />
      </div>
      <Skeleton className="h-28 rounded-3xl" />
      <Skeleton className="h-52 rounded-3xl" />
      <Skeleton className="h-44 rounded-3xl" />
    </SkeletonGroup>
  );
}

/** Kuryer → Asosiy (B31, mijoz namunasi 1:1): ko'rsatkichlar, maqsad, marshrut, yangi buyurtma. */
export function HomePage() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery(tasksQuery(session));
  const [me, setMe] = useState<LatLng | null>(null);

  useEffect(() => {
    let alive = true;
    void currentGeo().then((g) => {
      if (alive && g) setMe({ lat: g.lat, lng: g.lng });
    });
    return () => {
      alive = false;
    };
  }, []);

  const active = q.data?.items.filter(isActive) ?? [];
  const fresh = active.find((x) => x.status === 'ASSIGNED') ?? null;
  const current =
    active.find((x) => x.status === 'ON_THE_WAY') ??
    active.find((x) => x.status === 'ACCEPTED') ??
    null;
  const focus = current ?? fresh;
  const card = fresh ?? current;

  return (
    <>
      <PageHeader
        title={<Logo className="h-11" />}
        subtitle={t('courier.app.name')}
        className={cn(
          // B33: xira binafsha fon, pastki burchaklar yumaloq; tugmalar oq "chip" ichida.
          'rounded-b-3xl border-b-0 bg-header-soft pb-4 shadow-sm',
          '[&_[data-header-chip]]:bg-header-chip [&_[data-header-chip]]:shadow-xs',
        )}
      />
      <PageBody className="pb-6">
        <div className="flex flex-col gap-4" onPointerDown={unlockSound}>
          {q.isPending ? (
            <HomeSkeleton />
          ) : q.isError ? (
            <ErrorState
              title={t('courier.loadError')}
              description={errorMessage(t, q.error)}
              onRetry={() => void q.refetch()}
              retrying={q.isFetching}
            />
          ) : (
            <HomeBody data={q.data} me={me} focus={focus} card={card} fresh={fresh !== null} />
          )}
        </div>
      </PageBody>
    </>
  );
}

function HomeBody({
  data,
  me,
  focus,
  card,
  fresh,
}: {
  data: CourierTasks;
  me: LatLng | null;
  focus: CourierTask | null;
  card: CourierTask | null;
  fresh: boolean;
}) {
  const { t } = useTranslation();
  const stats = todayStats(data);
  const goal = dailyGoal() ?? stats.total;
  return (
    <>
      <div className="grid grid-cols-3 gap-3" data-testid="courier-stats">
        <StatTile
          icon={<Box aria-hidden />}
          tone="purple"
          value={stats.total}
          label={t('courier.app.todayOrders')}
        />
        <StatTile
          icon={<CircleCheck aria-hidden />}
          tone="green"
          value={stats.delivered}
          label={t('courier.app.delivered')}
        />
        <StatTile
          icon={<Clock3 aria-hidden />}
          tone="orange"
          value={stats.inProgress}
          label={t('courier.app.inProgress')}
        />
      </div>

      <GoalCard delivered={stats.delivered} goal={goal} />

      <RouteMap task={focus} me={me} />

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-xl font-bold text-1">
            {fresh || !card ? t('courier.app.newOrder') : t('courier.app.currentOrder')}
          </h2>
          <Link
            to="/orders"
            className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-link focus-visible:shadow-ring focus-visible:outline-none"
          >
            {t('courier.app.all')}
            <ArrowRight aria-hidden className="size-5" />
          </Link>
        </div>
        {card ? (
          <OrderCard task={card} me={me} data={data} />
        ) : (
          <div className="flex items-center gap-3 rounded-3xl border border-border/70 bg-surface p-4 shadow-sm">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
              <Box aria-hidden className="size-7" />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold text-1">{t('courier.app.noOrders')}</span>
              <span className="block text-sm text-2">{t('courier.app.noOrdersText')}</span>
            </span>
          </div>
        )}
      </section>
    </>
  );
}
