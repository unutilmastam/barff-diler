import { errorMessage, useSession } from '@barff/core';
import { distanceMeters, type CourierTasks } from '@barff/shared';
import {
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  PageBody,
  PageHeader,
  SkeletonCard,
  buttonClass,
  haptic,
  toast,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Settings2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { currentGeo, soundEnabled, tasksQuery } from './api';
import { CourierCard, GpsIndicator } from './Duty';
import { CourierStats, RouteCard, WeekStats } from './HomeWidgets';
import { SettingsSheet } from './SettingsSheet';
import { playNewTask, unlockSound } from './sound';
import { TaskCard } from './TaskCard';

/** Yangi biriktirilgan topshiriqlarni aniqlash: ovoz + tebranish + xabar. */
function useNewTaskSignal(data: CourierTasks | undefined) {
  const { t } = useTranslation();
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!data) return;
    const ids = data.items.filter((x) => x.status === 'ASSIGNED').map((x) => x.id);
    if (seen.current === null) {
      seen.current = new Set(ids);
      return;
    }
    const fresh = ids.filter((id) => !seen.current?.has(id));
    for (const id of ids) seen.current.add(id);
    if (fresh.length === 0) return;
    haptic(200);
    if (soundEnabled()) playNewTask();
    toast.info(t('courier.newTask', { count: fresh.length }));
  }, [data, t]);
}

/** Kuryer → Topshiriqlar (docs/06 §4): katta kartalar, to'lov bloki, holat. */
export function TasksPage() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery(tasksQuery(session));
  const [settings, setSettings] = useState(false);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  useNewTaskSignal(q.data);

  useEffect(() => {
    let alive = true;
    void currentGeo().then((g) => {
      if (alive && g) setMe({ lat: g.lat, lng: g.lng });
    });
    return () => {
      alive = false;
    };
  }, []);

  const distanceTo = (task: { lat: number | null; lng: number | null }) =>
    me && task.lat !== null && task.lng !== null
      ? distanceMeters(me, { lat: task.lat, lng: task.lng })
      : null;
  // Joriy topshiriq: avval yo'ldagisi, bo'lmasa birinchisi.
  const current = q.data?.items.find((x) => x.status === 'ON_THE_WAY') ?? q.data?.items[0] ?? null;

  const header = (
    <PageHeader
      title={t('courier.home.hello')}
      subtitle={t('courier.home.helloSub')}
      actions={
        <IconButton
          label={t('courier.settings.open')}
          icon={<Settings2 aria-hidden />}
          variant="ghost"
          onClick={() => {
            unlockSound();
            setSettings(true);
          }}
        />
      }
    />
  );

  return (
    <>
      {header}
      <PageBody>
        {/* Birinchi bosishda ovoz ochiladi (brauzer talabi). */}
        <div className="flex flex-col gap-4" onPointerDown={unlockSound}>
          {q.isPending ? (
            <div className="grid gap-3" aria-busy="true">
              {Array.from({ length: 3 }, (_, i) => (
                <SkeletonCard key={i} className="h-52" />
              ))}
            </div>
          ) : q.isError ? (
            <ErrorState
              title={t('courier.loadError')}
              description={errorMessage(t, q.error)}
              onRetry={() => void q.refetch()}
              retrying={q.isFetching}
            />
          ) : (
            <>
              <CourierCard status={q.data.courierStatus} consent={q.data.trackingConsent} />
              <GpsIndicator />
              <CourierStats data={q.data} />
              {current ? (
                <Link
                  to="/task/$id"
                  params={{ id: current.id }}
                  className={buttonClass('primary', 'lg', true)}
                  data-testid="next-task"
                >
                  <Icon.DeliveryTruck aria-hidden className="size-5" />
                  {t('courier.home.next')}
                  <ArrowRight aria-hidden className="size-5" />
                </Link>
              ) : null}
              {q.data.courierStatus === 'OFF' ? (
                <p className="rounded-lg bg-warning-soft p-3 text-sm text-warning">
                  {t('courier.status.offHint')}
                </p>
              ) : null}
              {q.data.items.length === 0 ? (
                <EmptyState
                  icon={<Icon.DeliveryTruck aria-hidden />}
                  title={t('courier.empty.title')}
                  description={t('courier.empty.text')}
                />
              ) : null}
              {current ? (
                <RouteCard task={current} me={me} distanceM={distanceTo(current)} />
              ) : null}
              <WeekStats week={q.data.week} />
              {q.data.items.length > 0 ? (
                <section id="tasks" className="flex scroll-mt-20 flex-col gap-3">
                  <h2 className="font-heading text-lg font-bold">
                    {t('courier.title')} <span className="text-3">· {q.data.items.length}</span>
                  </h2>
                  <div className="stagger grid gap-3">
                    {q.data.items.map((task) => (
                      <TaskCard key={task.id} task={task} distanceM={distanceTo(task)} />
                    ))}
                  </div>
                </section>
              ) : null}
            </>
          )}
        </div>
      </PageBody>
      <SettingsSheet
        open={settings}
        onClose={() => {
          setSettings(false);
        }}
      />
    </>
  );
}
