import { Suspense, lazy } from 'react';

// Sozlamalar qo'shimchasi (Statistika, B71 daftar rejimi) — bosh JS ga tushmaydi.
const AgentSettingsLazy = lazy(() =>
  import('./AgentSettings').then((m) => ({ default: m.AgentSettings })),
);

export function AgentSettingsSlot() {
  return (
    <Suspense fallback={null}>
      <AgentSettingsLazy />
    </Suspense>
  );
}
