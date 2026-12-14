import { lazy, Suspense } from 'react';

// GPS kuzatuvi, oflayn navbat va yangi topshiriq signali — alohida chunk'lar (≤ 180 KB, docs/15 §C).
const DutyTrackerLazy = lazy(() => import('./Duty').then((m) => ({ default: m.DutyTracker })));
const QueueSyncLazy = lazy(() => import('./QueueSync').then((m) => ({ default: m.QueueSync })));
const SignalLazy = lazy(() =>
  import('./NewTaskSignal').then((m) => ({ default: m.NewTaskSignal })),
);

export function DutyLayer() {
  return (
    <Suspense fallback={null}>
      <QueueSyncLazy />
      <DutyTrackerLazy />
      <SignalLazy />
    </Suspense>
  );
}
