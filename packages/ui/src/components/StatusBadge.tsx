import { ORDER_STATUS_META, type OrderStatus } from '@barff/shared';
import { cn } from '../lib/cn';
import { statusToneClass } from './tones';

export interface StatusBadgeProps {
  status: OrderStatus;
  size?: 'sm' | 'md';
  className?: string;
}

/** Buyurtma holati belgisi — nom va rang packages/shared dagi ORDER_STATUS_META dan. */
export function StatusBadge({ status, size = 'md', className }: StatusBadgeProps) {
  const meta = ORDER_STATUS_META[status];
  return (
    <span
      data-status={status}
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-semibold',
        'transition-colors duration-(--dur-slow) ease-out',
        size === 'md' ? 'h-6.5 pr-2.5 pl-2 text-xs' : 'h-5.5 pr-2 pl-1.5 text-[11px]',
        statusToneClass[meta.tone],
        className,
      )}
    >
      <i
        aria-hidden
        className={cn('size-1.75 rounded-full bg-current', meta.live && 'animate-pulse-dot')}
      />
      {meta.label}
    </span>
  );
}
