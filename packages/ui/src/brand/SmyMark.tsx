import { cn } from '../lib/cn';
import { SMY_LOGO_TEXT, SMY_MARK_TEXT } from './smy';

export interface SmyMarkProps {
  /** `mark` — kichik xira "SMY" (4 ta zavod ilovasi); `full` — "SMY TECHNOLOGY" (SMY ilovasi). */
  variant?: 'mark' | 'full';
  className?: string;
}

/**
 * ITcoDe / SMY TECHNOLOGY muallifligi belgisi (docs/15 §B): kichik, xira, ko'zga tashlanmaydi.
 * `pointer-events: none` — hech qachon tugma yoki kontentni to'smaydi; `aria-hidden` —
 * ekran o'quvchisi uchun shovqin emas. Olib tashlash yoki kattalashtirish taqiqlangan (CLAUDE.md §17).
 * Ko'rinish `.smy-mark` (styles/base.css) va `--smy-mark-*` tokenlarida.
 */
export function SmyMark({ variant = 'mark', className }: SmyMarkProps) {
  return (
    <span aria-hidden="true" data-smy-mark={variant} className={cn('smy-mark', className)}>
      {variant === 'full' ? SMY_LOGO_TEXT : SMY_MARK_TEXT}
    </span>
  );
}
