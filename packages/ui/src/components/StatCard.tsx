import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Card } from './Card';
import { accentToneClass, type AccentTone } from './tones';

export interface StatCardProps {
  label: ReactNode;
  value: ReactNode;
  icon?: ReactNode;
  tone?: AccentTone;
  /** Qo'shimcha qator: "+3 so'nggi soatda". */
  delta?: ReactNode;
  deltaTone?: 'positive' | 'negative' | 'neutral';
  className?: string;
}

const deltaClass = {
  positive: 'text-success',
  negative: 'text-danger',
  neutral: 'text-3',
} as const;

/** KPI kartasi (admin dashboard). */
export function StatCard({
  label,
  value,
  icon,
  tone = 'primary',
  delta,
  deltaTone = 'positive',
  className,
}: StatCardProps) {
  return (
    <Card padding="md" elevation="sm" className={cn('flex items-center gap-3', className)}>
      {icon ? (
        <div
          className={cn(
            'grid size-11 shrink-0 place-items-center rounded-md [&_svg]:size-5.5',
            accentToneClass[tone],
          )}
        >
          {icon}
        </div>
      ) : null}
      <div className="min-w-0">
        <div className="text-[13px] text-3">{label}</div>
        <div className="font-display text-xl font-bold tracking-tight tabular-nums">{value}</div>
        {delta ? (
          <div className={cn('text-[11px] font-bold', deltaClass[deltaTone])}>{delta}</div>
        ) : null}
      </div>
    </Card>
  );
}
