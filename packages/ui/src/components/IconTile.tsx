import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { tileToneClass, type TileTone } from './tones';

export interface IconTileProps {
  tone: TileTone;
  children: ReactNode;
  /** sm 36px, md 44px, lg 52px. */
  size?: 'sm' | 'md' | 'lg';
  /** Doira (bildirishnomalar) yoki yumaloq kvadrat. */
  shape?: 'circle' | 'square';
  className?: string;
}

const sizeClass = {
  sm: 'size-9 [&_svg]:size-4.5',
  md: 'size-11 [&_svg]:size-5.5',
  lg: 'size-13 [&_svg]:size-6.5',
} as const;

/** Rangli gradient fon ustida oq ikonka (namuna dizayn: KPI, bildirishnoma, menyu). */
export function IconTile({
  tone,
  children,
  size = 'md',
  shape = 'square',
  className,
}: IconTileProps) {
  return (
    <span
      aria-hidden
      className={cn(
        'icon-duo grid shrink-0 place-items-center [&_svg]:stroke-[2.2]',
        shape === 'circle' ? 'rounded-full' : size === 'sm' ? 'rounded-sm' : 'rounded-md',
        sizeClass[size],
        tileToneClass[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * Bosh sahifadagi katta rangli tugma-plitka (namuna: "Yangi buyurtma" — yashil,
 * "Magazinlarim" — ko'k, ...). Havola/tugma elementiga qo'yiladigan klasslar.
 */
export function actionTileClass(tone: TileTone): string {
  return cn(
    'icon-duo relative flex min-h-[104px] flex-col items-center justify-center gap-2 overflow-hidden rounded-lg px-3 py-4 text-center',
    'text-[17px] leading-tight font-bold tracking-[-0.01em] [&_svg]:size-8 [&_svg]:stroke-[2]',
    'transition-[transform,filter] duration-(--dur) ease-out hover:brightness-[1.06] active:scale-[0.97]',
    'focus-visible:shadow-ring focus-visible:outline-none',
    tileToneClass[tone],
  );
}
