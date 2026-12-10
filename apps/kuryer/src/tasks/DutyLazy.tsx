import { lazy, Suspense } from 'react';

// GPS kuzatuvi va oflayn navbat — alohida chunk'lar (boshlang'ich JS ≤ 180 KB, docs/15 §C).
const DutyTrackerLazy = lazy(() => import('./Duty').then((m) => ({ default: m.DutyTracker })));
const QueueSyncLazy = lazy(() => import('./QueueSync').then((m) => ({ default: m.QueueSync })));

export function DutyLayer() {
  return (
    <Suspense fallback={null}>
      <QueueSyncLazy />
      <DutyTrackerLazy />
    </Suspense>
  );
}
