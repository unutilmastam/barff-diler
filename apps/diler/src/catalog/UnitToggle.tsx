import { cn, haptic } from '@barff/ui';
import { useTranslation } from 'react-i18next';
import { useCartStore, type QtyUnit } from '../cart/store';

const MODES: readonly QtyUnit[] = ['PIECE', 'PACK'];

/**
 * DONA | BLOK almashtirgich (SAVOLLAR #128): katalog kartalari, savat va klaviatura shu birlikda
 * ishlaydi. Shisha "pill" — sarlavhaning o'ng burchagida; tanlov qurilmada eslab qolinadi.
 */
export function UnitToggle({ className }: { className?: string }) {
  const { t } = useTranslation();
  const unit = useCartStore((s) => s.unit);
  const setUnit = useCartStore((s) => s.setUnit);

  return (
    <div
      role="radiogroup"
      aria-label={t('catalog.unitMode')}
      className={cn(
        'glass relative grid shrink-0 grid-cols-2 rounded-full border border-glass-border p-1 shadow-sm',
        className,
      )}
    >
      {/* Sirpanuvchi ko'rsatkich — tanlangan tugma ostida. */}
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-primary bg-grad-primary shadow-primary',
          'transition-transform duration-(--dur) ease-(--ease-out) motion-reduce:transition-none',
          unit === 'PACK' && 'translate-x-full',
        )}
      />
      {MODES.map((m) => {
        const on = unit === m;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => {
              if (on) return;
              haptic();
              setUnit(m);
            }}
            className={cn(
              'relative z-[1] min-h-11 min-w-16 cursor-pointer rounded-full px-3 font-heading text-sm font-extrabold tracking-wide',
              'transition-colors duration-(--dur-fast) focus-visible:shadow-ring focus-visible:outline-none',
              on ? 'text-on-primary' : 'text-2 hover:text-1',
            )}
          >
            {m === 'PIECE' ? t('catalog.modePiece') : t('catalog.modePack')}
          </button>
        );
      })}
    </div>
  );
}
