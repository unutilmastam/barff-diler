import type { Availability } from '@barff/shared';
import { cn } from '@barff/ui';
import { useTranslation } from 'react-i18next';

const DOT: Record<Availability, string> = {
  IN_STOCK: 'bg-success',
  LOW: 'bg-warning',
  OUT: 'bg-danger',
};

/**
 * "Kam qoldi" / "Tugagan" belgisi — aniq son ko'rsatilmaydi (docs/04).
 * preview.html `.tag`: neytral fon + matn (WCAG AA), holat — rangli nuqta.
 */
export function AvailabilityTag({
  availability,
  className,
}: {
  availability: Availability;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-sm bg-surface px-1.5 py-0.5 text-xs font-bold text-2 shadow-xs',
        className,
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', DOT[availability])} />
      {t(`availability.${availability}`)}
    </span>
  );
}
