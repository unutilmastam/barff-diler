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

/** Konsol holat belgisi: faol — yashil "nafas" nuqta, to'xtagan — qizil. */
export function StatusPill({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        'smy-mono inline-flex items-center gap-1.5 self-start rounded-full border px-2.5 py-1 text-xs font-semibold uppercase',
        on
          ? 'border-(--smy-ok-line) bg-(--smy-ok-soft) text-(--smy-ok)'
          : 'border-danger/40 bg-danger-soft text-danger',
      )}
    >
      <span
        aria-hidden
        className={cn('size-1.5 rounded-full', on ? 'smy-pulse bg-(--smy-ok)' : 'bg-danger')}
      />
      {children}
    </span>
  );
}

/** Konsol kvadrat ikonka. */
export function NeonIcon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-(--border-strong) bg-(--surface-2) text-(--smy-neon) [&_svg]:size-5',
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Bo'lim sarlavhasi: chapda nom, o'ngda konsol yozuvi. */
export function SectionHead({
  id,
  title,
  aside,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-1">
      <h2 id={id} className="text-base font-semibold text-1">
        {title}
      </h2>
      {aside ? <span className="smy-mono text-xs text-3">{aside}</span> : null}
    </div>
  );
}

/** Foiz chizig'i: 70% dan — qahrabo, 90% dan — qizil. */
export function Meter({ ratio, label }: { ratio: number; label: string }) {
  const r = Math.min(1, Math.max(0, ratio));
  const tone = r >= 0.9 ? 'bg-danger' : r >= 0.7 ? 'bg-(--smy-neon)' : 'bg-(--smy-cyan)';
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(r * 100)}
      className="h-1.5 overflow-hidden rounded-full bg-(--smy-track)"
    >
      <div
        className={cn('smy-bar h-full rounded-full', tone)}
        style={{ width: `${String(r * 100)}%` }}
      />
    </div>
  );
}

/** Kichik chiziqli grafik (javob vaqti tarixi). */
export function Sparkline({
  values,
  className,
}: {
  values: readonly number[];
  className?: string;
}) {
  if (values.length < 2) {
    return <div aria-hidden className={cn('h-5', className)} />;
  }
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = Math.max(1, max - min);
  const step = 140 / (values.length - 1);
  const d = values
    .map(
      (v, i) =>
        `${i ? 'L' : 'M'}${(i * step).toFixed(1)} ${(18 - ((v - min) / span) * 16).toFixed(1)}`,
    )
    .join(' ');
  return (
    <svg
      viewBox="0 0 140 20"
      preserveAspectRatio="none"
      aria-hidden
      className={cn('h-5 w-full', className)}
    >
      <path
        d={d}
        fill="none"
        stroke="var(--smy-cyan)"
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
