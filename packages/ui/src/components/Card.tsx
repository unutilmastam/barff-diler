import { motion, type HTMLMotionProps } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { DURATION, EASE_OUT } from '../lib/motion';

export interface CardProps extends HTMLMotionProps<'div'> {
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
    <motion.div
      initial={appear ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATION.base, ease: EASE_OUT }}
      className={cn(
        'rounded-lg border border-border bg-surface',
        shadowClass[elevation],
        padClass[padding],
        interactive &&
          'cursor-pointer transition-shadow duration-(--dur) hover:shadow-lg active:scale-[0.99]',
        className,
      )}
      {...props}
    >
      {children}
    </motion.div>
  );
}
