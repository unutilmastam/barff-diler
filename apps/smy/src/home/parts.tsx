import type { ManagedApp } from './apps';
import { cn } from '@barff/ui';
import { ClipboardList, LayoutDashboard, Truck, Warehouse } from 'lucide-react';
import type { ReactNode } from 'react';

const ICONS: Record<ManagedApp, ReactNode> = {
  admin: <LayoutDashboard aria-hidden />,
  diler: <ClipboardList aria-hidden />,
  ombor: <Warehouse aria-hidden />,
  kuryer: <Truck aria-hidden />,
};

/** Ilova belgisi. */
export function AppIcon({ id }: { id: ManagedApp }) {
  return ICONS[id];
}

/** Neon belgi: faol — yashil nuqta, to'xtagan — qizil. */
export function StatusPill({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 self-start rounded-full px-2.5 py-1 text-xs font-semibold',
        on ? 'bg-(--smy-neon-soft) text-(--smy-neon)' : 'bg-danger-soft text-danger',
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', on ? 'smy-dot' : 'bg-danger')} />
      {children}
    </span>
  );
}

/** Neon kvadrat ikonka. */
export function NeonIcon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-2xl border border-(--smy-neon-line) bg-(--smy-neon-soft) text-(--smy-neon) [&_svg]:size-5.5',
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Server tokchasi rasmi (namunadagi kabi): chiroqlar ketma-ket yonadi. */
export function ServerArt({ className }: { className?: string }) {
  const rows = [0, 1, 2];
  return (
    <svg viewBox="0 0 120 110" aria-hidden className={className}>
      <ellipse cx="60" cy="102" rx="50" ry="6" fill="var(--smy-neon-soft)" />
      {rows.map((r) => (
        <g key={r} transform={`translate(10 ${String(8 + r * 30)})`}>
          <rect
            width="100"
            height="24"
            rx="6"
            fill="var(--smy-rack)"
            stroke="var(--smy-rack-edge)"
            strokeWidth="1.5"
          />
          <rect x="10" y="9" width="44" height="6" rx="3" fill="var(--smy-rack-edge)" />
          {[0, 1, 2].map((i) => (
            <circle
              key={i}
              cx={70 + i * 10}
              cy="12"
              r="3"
              className="smy-led"
              style={{ animationDelay: `${String((r * 3 + i) * 0.25)}s` }}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}
