import { TrendingDown, TrendingUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Card } from './Card';
import { AnimatedNumber } from './Money';
import { Sparkline } from './Sparkline';
import { accentTile, accentToneClass, tileSoftClass, type AccentTone } from './tones';

export interface StatCardProps {
  label: ReactNode;
  value: ReactNode;
  icon?: ReactNode;
  tone?: AccentTone;
  /** Qo'shimcha qator: "+3 so'nggi soatda" yoki "+15%". */
  delta?: ReactNode;
  deltaTone?: 'positive' | 'negative' | 'neutral';
  /** Mini trend (masalan oxirgi 7 kun) — o'ngda sparkline. */
  trend?: readonly number[];
  className?: string;
}

const deltaClass = {
  positive: 'text-success',
  negative: 'text-danger',
  neutral: 'text-3',
} as const;

/**
 * KPI kartasi (dizayn v5): chapda och rangli doira + rangli ikonka,
 * katta raqam, ostida nomi; o'sish/pasayish — yashil/qizil strelka bilan.
 */
export function StatCard({
  label,
  value,
  icon,
  tone = 'primary',
  delta,
  deltaTone = 'positive',
  trend,
  className,
}: StatCardProps) {
  const tile = accentTile[tone];
  return (
    <Card
      padding="md"
      elevation="md"
      className={cn(
        '@container flex flex-col items-start gap-3 @[13rem]:flex-row @[13rem]:items-center @[13rem]:gap-3.5',
        className,
      )}
    >
      {icon ? (
        <div
          className={cn(
            'grid size-12 shrink-0 place-items-center rounded-full [&_svg]:size-5.5',
            tile ? tileSoftClass[tile] : accentToneClass[tone],
          )}
        >
          {icon}
        </div>
      ) : null}
      <div className="w-full min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-2">{label}</div>
        <div className="figure truncate text-2xl text-1">
          {typeof value === 'number' ? <AnimatedNumber value={value} /> : value}
        </div>
        {delta ? (
          <div
            className={cn(
              'mt-0.5 inline-flex items-center gap-1 text-xs font-bold [&_svg]:size-3.5',
              deltaClass[deltaTone],
            )}
          >
            {deltaTone === 'positive' ? (
              <TrendingUp aria-hidden />
            ) : deltaTone === 'negative' ? (
              <TrendingDown aria-hidden />
            ) : null}
            {delta}
          </div>
        ) : null}
      </div>
      {trend && trend.length > 1 ? (
        <Sparkline
          values={trend}
          className={cn(
            'hidden shrink-0 @[16rem]:block',
            deltaTone === 'negative' ? 'text-danger' : 'text-primary',
          )}
        />
      ) : null}
    </Card>
  );
}
