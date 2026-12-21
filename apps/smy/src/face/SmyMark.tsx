import { cn } from '@barff/ui';

/** B98: SMY Control belgisi — neon olti burchak ichida "S" sxemasi (SVG, ranglar tokenlardan). */
export function SmyMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn('size-12', className)}>
      <path
        d="M32 3 57 17.5v29L32 61 7 46.5v-29Z"
        fill="var(--surface-3)"
        stroke="var(--smy-neon)"
        strokeWidth="2.5"
        strokeLinejoin="round"
        style={{ filter: 'drop-shadow(0 0 6px var(--smy-neon-line))' }}
      />
      <path
        d="M42 22H27a5 5 0 0 0 0 10h10a5 5 0 0 1 0 10H22"
        fill="none"
        stroke="var(--smy-neon)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="42" cy="22" r="3" fill="var(--smy-neon)" />
      <circle cx="22" cy="42" r="3" fill="var(--smy-neon)" />
    </svg>
  );
}
