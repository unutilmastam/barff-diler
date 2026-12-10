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
const shadowClass = { sm: 'shadow-sm', md: 'shadow-md', lg: 'shadow-lg' } as const;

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
        // Shisha 2-daraja: shaffof oq + blur, oq chegara, ichki yorug'lik aksi (shadow-md).
        'rounded-lg border border-glass-border card-glass',
        shadowClass[elevation],
        padClass[padding],
        interactive &&
          'cursor-pointer transition-[box-shadow,transform] duration-(--dur) ease-out hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.99]',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
