import { lazy, Suspense } from 'react';

// Offline banner va navbat — alohida chunk (boshlang'ich JS ≤ 180 KB, docs/15 §C).
const OfflineLayerLazy = lazy(() =>
  import('./OfflineLayer').then((m) => ({ default: m.OfflineLayer })),
);
const OutboxBadgeLazy = lazy(() =>
  import('./OfflineLayer').then((m) => ({ default: m.OutboxBadge })),
);
export function OfflineLayer() {
  return (
    <Suspense fallback={null}>
      <OfflineLayerLazy />
    </Suspense>
  );
}
export function OutboxBadge() {
  return (
    <Suspense fallback={null}>
      <OutboxBadgeLazy />
    </Suspense>
  );
}
