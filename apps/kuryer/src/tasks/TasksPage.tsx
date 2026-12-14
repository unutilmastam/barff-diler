import { errorMessage, useSession } from '@barff/core';
import { distanceMeters } from '@barff/shared';
import { EmptyState, ErrorState, Icon, PageBody, PageHeader, SkeletonCard } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { currentGeo, tasksQuery } from './api';
import { GpsIndicator } from './Duty';
import { unlockSound } from './sound';
import { TaskCard } from './TaskCard';

/** Kuryer → Buyurtmalar (B31): barcha faol topshiriqlar — katta kartalar, to'lov bloki, holat. */
export function TasksPage() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery(tasksQuery(session));
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    let alive = true;
    void currentGeo().then((g) => {
      if (alive && g) setMe({ lat: g.lat, lng: g.lng });
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <>
      <PageHeader
        title={t('courier.app.ordersTitle')}
        subtitle={q.data ? t('courier.subtitle', { count: q.data.items.length }) : undefined}
      />
      <PageBody>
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
              <div className="empty:hidden">
                <GpsIndicator />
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
                <div id="tasks" className="stagger grid gap-3">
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
    </>
  );
}
