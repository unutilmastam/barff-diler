import { errorMessage, useSession } from '@barff/core';
import { distanceMeters, type CourierTasks } from '@barff/shared';
import {
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  Money,
  PageBody,
  PageHeader,
  SegmentedControl,
  SkeletonCard,
  haptic,
  toast,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Settings2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KURYER_KEY, currentGeo, setStatus, soundEnabled, tasksQuery } from './api';
import { useLocationReporter } from './hooks';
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
  const qc = useQueryClient();
  const q = useQuery(tasksQuery(session));
  const [settings, setSettings] = useState(false);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  useNewTaskSignal(q.data);
  useLocationReporter(q.data?.items.some((x) => x.status === 'ON_THE_WAY') ?? false);

  useEffect(() => {
    let alive = true;
    void currentGeo().then((g) => {
      if (alive && g) setMe({ lat: g.lat, lng: g.lng });
    });
    return () => {
      alive = false;
    };
  }, []);

  const status = useMutation({
    mutationFn: (s: 'FREE' | 'OFF') => setStatus(session, s),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KURYER_KEY });
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  const header = (
    <PageHeader
      title={t('courier.title')}
      subtitle={q.data ? t('courier.subtitle', { count: q.data.items.length }) : undefined}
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
            <div className="grid gap-3 md:grid-cols-2" aria-busy="true">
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
              <div className="flex flex-wrap items-center gap-3">
                <SegmentedControl
                  aria-label={t('courier.status.label')}
                  value={q.data.courierStatus === 'OFF' ? 'OFF' : 'FREE'}
                  onValueChange={(v) => {
                    if (v === 'FREE' || v === 'OFF') status.mutate(v);
                  }}
                  items={[
                    {
                      value: 'FREE',
                      label:
                        q.data.courierStatus === 'BUSY'
                          ? t('courier.status.busy')
                          : t('courier.status.on'),
                    },
                    { value: 'OFF', label: t('courier.status.off') },
                  ]}
                />
                {q.data.cashOnHand > 0 ? (
                  <Link
                    to="/cash"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-pay-cash-bg px-3 text-sm font-semibold text-pay-cash focus-visible:shadow-ring focus-visible:outline-none"
                  >
                    <Icon.CashCollect aria-hidden className="size-4" />
                    <Money value={q.data.cashOnHand} />
                  </Link>
                ) : null}
              </div>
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
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {q.data.items.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      distanceM={
                        me && task.lat !== null && task.lng !== null
                          ? distanceMeters(me, { lat: task.lat, lng: task.lng })
                          : null
                      }
                    />
                  ))}
                </div>
              )}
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
