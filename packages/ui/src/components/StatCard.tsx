import { TrendingDown, TrendingUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Card } from './Card';
import { AnimatedNumber } from './Money';
import { accentTile, accentToneClass, tileToneClass, type AccentTone } from './tones';

export interface StatCardProps {
  label: ReactNode;
  value: ReactNode;
  icon?: ReactNode;
  tone?: AccentTone;
  /** Qo'shimcha qator: "+3 so'nggi soatda" yoki "+15%". */
  delta?: ReactNode;
  deltaTone?: 'positive' | 'negative' | 'neutral';
  className?: string;
}

const deltaClass = {
  positive: 'text-success',
  negative: 'text-danger',
  neutral: 'text-3',
} as const;

/**
 * KPI kartasi (namuna dizayn): chapda rangli gradient plitka + oq ikonka,
 * katta raqam, ostida nomi; o'sish/pasayish — yashil/qizil strelka bilan.
 */
export function StatCard({
  label,
  value,
  icon,
  tone = 'primary',
  delta,
  deltaTone = 'positive',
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
            'grid size-12 shrink-0 place-items-center rounded-md [&_svg]:size-6 [&_svg]:stroke-[2.1]',
            tile ? tileToneClass[tile] : accentToneClass[tone],
          )}
        >
          {icon}
        </div>
      ) : null}
      <div className="w-full min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-3">{label}</div>
        <div className="figure truncate text-[24px] leading-7 text-1">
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
    </Card>
  );
}
