import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../lib/cn';

export interface CardProps extends ComponentProps<'div'> {
  /** Ichki bo'shliq: none 0, sm 12px, md 16px, lg 20px. */
  padding?: 'none' | 'sm' | 'md' | 'lg';
  elevation?: 'sm' | 'md' | 'lg';
  /** Paydo bo'lish animatsiyasi (y: 8 → 0). */
  appear?: boolean;
  /** Bosiladigan karta — hover soyasi. */
  interactive?: boolean;
  children?: ReactNode;
}

const padClass = { none: '', sm: 'p-3', md: 'p-4', lg: 'p-5' } as const;
const shadowClass = { sm: 'shadow-xs', md: 'shadow-sm', lg: 'shadow-md' } as const;

export function Card({
  padding = 'lg',
  elevation = 'md',
  appear = true,
  interactive = false,
  className,
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        appear && 'motion-safe:animate-rise',
        'rounded-lg border border-border/70 bg-surface',
        shadowClass[elevation],
        padClass[padding],
        interactive &&
          'cursor-pointer transition-shadow duration-(--dur) hover:shadow-md active:scale-[0.99]',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
