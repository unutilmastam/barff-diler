import { useId } from 'react';

/**
 * "Bugungi maqsad" kartasidagi kubok (B31, namuna). Sof SVG, ranglar — tokenlar
 * (`--trophy-*`, `--goal-card-muted`), PNG/emoji emas (CLAUDE.md §8).
 */
export function Trophy({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  const gold = `tg-${id}`;
  const shine = `ts-${id}`;
  const stop = (v: string) => ({ stopColor: `var(${v})` });
  return (
    <svg viewBox="0 0 120 140" aria-hidden className={className} focusable="false">
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={stop('--trophy-light')} />
          <stop offset="0.55" style={stop('--trophy-mid')} />
          <stop offset="1" style={stop('--trophy-dark')} />
        </linearGradient>
        <linearGradient id={shine} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" style={{ ...stop('--goal-card-fg'), stopOpacity: 0.7 }} />
          <stop offset="1" style={{ ...stop('--goal-card-fg'), stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      {/* Uchqunlar */}
      <g style={{ fill: 'var(--trophy-light)' }}>
        <path d="M14 30l2.2 5.8L22 38l-5.8 2.2L14 46l-2.2-5.8L6 38l5.8-2.2z" />
        <path d="M106 18l1.6 4.2 4.4 1.8-4.4 1.6-1.6 4.4-1.8-4.4-4.2-1.6 4.2-1.8z" />
        <path d="M110 74l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z" />
      </g>
      <g style={{ fill: 'var(--goal-card-muted)', opacity: 0.8 }}>
        <circle cx="24" cy="70" r="1.8" />
        <circle cx="98" cy="44" r="1.5" />
        <circle cx="34" cy="16" r="1.4" />
      </g>
      {/* Tutqichlar */}
      <path
        d="M30 30H16c0 20 10 30 22 32M90 30h14c0 20-10 30-22 32"
        fill="none"
        stroke={`url(#${gold})`}
        strokeWidth="7"
        strokeLinecap="round"
      />
      {/* Kosa */}
      <path d="M28 18h64v18c0 22-14 38-32 38S28 58 28 36z" fill={`url(#${gold})`} />
      <path d="M36 24h10v14c0 12 6 22 14 26-14-1-24-12-24-28z" fill={`url(#${shine})`} />
      {/* Oyoq va taglik */}
      <path d="M53 72h14l3 22H50z" fill={`url(#${gold})`} />
      <rect x="38" y="94" width="44" height="10" rx="3" fill={`url(#${gold})`} />
      <rect x="30" y="104" width="60" height="16" rx="4" style={{ fill: 'var(--trophy-dark)' }} />
      <rect
        x="34"
        y="108"
        width="52"
        height="4"
        rx="2"
        style={{ fill: 'var(--trophy-light)', opacity: 0.55 }}
      />
    </svg>
  );
}
