import { Minus, Plus } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '../lib/cn';

export interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Ekran o'quvchi uchun (masalan "Anor sharbati, yashik"). */
  label: string;
  /** Miqdor yonidagi birlik ("yashik"). */
  unit?: string;
  size?: 'md' | 'lg';
  disabled?: boolean;
  className?: string;
}

const HOLD_DELAY = 400;
const HOLD_INTERVAL = 80;

function useHoldRepeat(
  value: number,
  onChange: (v: number) => void,
  min: number,
  max: number,
  step: number,
) {
  const latest = useRef({ value, onChange, min, max, step });
  useLayoutEffect(() => {
    latest.current = { value, onChange, min, max, step };
  });
  const timers = useRef<{ delay?: number; repeat?: number }>({});

  const stop = () => {
    window.clearTimeout(timers.current.delay);
    window.clearInterval(timers.current.repeat);
    timers.current = {};
  };
  useEffect(() => stop, []);

  const bump = (dir: 1 | -1) => {
    const l = latest.current;
    const next = Math.min(l.max, Math.max(l.min, l.value + dir * l.step));
    if (next !== l.value) {
      l.value = next;
      l.onChange(next);
    }
  };

  const start = (dir: 1 | -1) => {
    bump(dir);
    timers.current.delay = window.setTimeout(() => {
      timers.current.repeat = window.setInterval(() => {
        bump(dir);
      }, HOLD_INTERVAL);
    }, HOLD_DELAY);
  };

  return { start, stop, bump };
}

/** Miqdor tanlash: −/+; uzoq bosilsa tez o'zgaradi. */
export function Stepper({
  value,
  onChange,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  step = 1,
  label,
  unit,
  size = 'md',
  disabled = false,
  className,
}: StepperProps) {
  const { start, stop, bump } = useHoldRepeat(value, onChange, min, max, step);

  const btn = cn(
    'grid place-items-center rounded-md text-primary transition-colors duration-(--dur-fast) cursor-pointer',
    'hover:bg-primary-soft active:scale-95 disabled:pointer-events-none disabled:opacity-40',
    size === 'md' ? 'size-11' : 'size-14',
  );
  const iconSize = size === 'md' ? 20 : 24;

  const onDown = (dir: 1 | -1) => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    start(dir);
  };
  const onKey = (dir: 1 | -1) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      bump(dir);
    }
  };

  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'inline-flex items-center rounded-lg border border-border bg-surface shadow-xs',
        disabled && 'opacity-60',
        className,
      )}
    >
      <button
        type="button"
        aria-label="Kamaytirish"
        disabled={disabled || value <= min}
        onPointerDown={onDown(-1)}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onKeyDown={onKey(-1)}
        className={btn}
      >
        <Minus size={iconSize} aria-hidden />
      </button>
      <output
        aria-live="polite"
        className={cn(
          'min-w-12 px-1 text-center font-display font-extrabold tabular-nums',
          size === 'md' ? 'text-lg' : 'text-2xl',
        )}
      >
        {value}
        {unit ? <span className="sr-only"> {unit}</span> : null}
      </output>
      <button
        type="button"
        aria-label="Ko‘paytirish"
        disabled={disabled || value >= max}
        onPointerDown={onDown(1)}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onKeyDown={onKey(1)}
        className={btn}
      >
        <Plus size={iconSize} aria-hidden />
      </button>
    </div>
  );
}
