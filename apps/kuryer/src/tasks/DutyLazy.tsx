import { lazy, Suspense } from 'react';

// GPS kuzatuvi — alohida chunk (boshlang'ich JS ≤ 180 KB, docs/15 §C).
const DutyTrackerLazy = lazy(() => import('./Duty').then((m) => ({ default: m.DutyTracker })));

export function DutyLayer() {
  return (
    <Suspense fallback={null}>
      <DutyTrackerLazy />
    </Suspense>
  );
}
