import { lazy, Suspense } from 'react';

// Sarlavha elementlari — alohida chunk (boshlang'ich JS ≤ 180 KB, docs/15 §C).
const parts = () => import('./HeaderParts');
const DutyLazy = lazy(() => parts().then((m) => ({ default: m.HeaderDuty })));
const AvatarLazy = lazy(() => parts().then((m) => ({ default: m.HeaderAvatar })));
const SettingsLazy = lazy(() =>
  import('./KuryerSettings').then((m) => ({ default: m.KuryerSettings })),
);

export function HeaderStart() {
  return (
    <Suspense fallback={<span aria-hidden className="h-9 w-20" />}>
      <DutyLazy />
    </Suspense>
  );
}

export function HeaderEnd() {
  return (
    <Suspense fallback={<span aria-hidden className="size-11" />}>
      <AvatarLazy />
    </Suspense>
  );
}

/** Sozlamalar sahifasidagi kuryer bo'limi (ovoz, kunlik maqsad). */
export function KuryerSettings() {
  return (
    <Suspense fallback={null}>
      <SettingsLazy />
    </Suspense>
  );
}
