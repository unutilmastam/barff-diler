import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn';

export interface ListGroupProps {
  /** Guruh sarlavhasi (kichik, kulrang, katta harfsiz). */
  title?: string;
  /** Guruh ostidagi izoh. */
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** iOS "inset grouped" ro'yxat: oq yumaloq blok, qatorlar orasida ingichka chiziq. */
export function ListGroup({ title, footer, className, children }: ListGroupProps) {
  return (
    <section className={cn('flex flex-col gap-1.5', className)}>
      {title ? <h2 className="px-4 text-[13px] font-medium text-3">{title}</h2> : null}
      <div className="overflow-hidden rounded-lg border border-glass-border glass-soft bg-surface shadow-sm">
        <div className="divide-y divide-border/70">{children}</div>
      </div>
      {footer ? <div className="px-4 text-xs text-3">{footer}</div> : null}
    </section>
  );
}

export type ListIconTone = 'primary' | 'info' | 'warning' | 'danger' | 'neutral';

const iconTone: Record<ListIconTone, string> = {
  primary: 'bg-primary-soft text-primary',
  info: 'bg-info-soft text-info',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  neutral: 'bg-surface-2 text-2',
};

interface RowContentProps {
  icon?: ReactNode;
  iconTone?: ListIconTone;
  title: ReactNode;
  subtitle?: ReactNode;
  /** O'ng tomon: qiymat, tugma yoki boshqaruv. */
  trailing?: ReactNode;
  danger?: boolean;
}

function RowContent({
  icon,
  iconTone: tone = 'neutral',
  title,
  subtitle,
  trailing,
  danger,
}: RowContentProps) {
  return (
    <>
      {icon ? (
        <span
          aria-hidden
          className={cn(
            'grid size-8 shrink-0 place-items-center rounded-sm [&_svg]:size-4.5',
            iconTone[danger ? 'danger' : tone],
          )}
        >
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block truncate text-[15px] font-medium',
            danger ? 'text-danger' : 'text-1',
          )}
        >
          {title}
        </span>
        {subtitle ? <span className="block truncate text-[13px] text-3">{subtitle}</span> : null}
      </span>
      {trailing ? (
        <span className="flex shrink-0 items-center gap-1.5 text-[15px] text-3">{trailing}</span>
      ) : null}
    </>
  );
}

export type ListRowProps = RowContentProps & { className?: string };

/** Oddiy qator (ichida boshqaruv bo'lishi mumkin). */
export function ListRow({ className, ...props }: ListRowProps) {
  return (
    <div className={cn('flex min-h-13 items-center gap-3 px-4 py-2', className)}>
      <RowContent {...props} />
    </div>
  );
}

export type ListButtonRowProps = RowContentProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'>;

/** Bosiladigan qator (ochiladigan oyna, amal). */
export function ListButtonRow({
  icon,
  iconTone: tone,
  title,
  subtitle,
  trailing,
  danger,
  className,
  ...props
}: ListButtonRowProps) {
  return (
    <button
      type="button"
      className={cn(
        'flex min-h-13 w-full cursor-pointer items-center gap-3 px-4 py-2 text-left',
        'transition-colors duration-(--dur-fast) hover:bg-surface-2 active:bg-surface-3',
        'focus-visible:bg-surface-2 focus-visible:outline-none',
        className,
      )}
      {...props}
    >
      <RowContent
        icon={icon}
        iconTone={tone}
        title={title}
        subtitle={subtitle}
        trailing={trailing}
        danger={danger}
      />
    </button>
  );
}

export interface ChoiceListProps<T extends string> {
  items: readonly { value: T; label: ReactNode }[];
  value: T | null;
  onValueChange: (value: T) => void;
  'aria-label': string;
  /** Tanlangan belgi rangi (masalan "Yetkazilmadi" sababi — danger). */
  tone?: 'primary' | 'danger';
  className?: string;
}

/** iOS uslubidagi bitta tanlov ro'yxati: qatorlar + tanlanganida ✓ belgisi. */
export function ChoiceList<T extends string>({
  items,
  value,
  onValueChange,
  tone = 'primary',
  className,
  ...aria
}: ChoiceListProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={aria['aria-label']}
      className={cn(
        'divide-y divide-border/70 overflow-hidden rounded-lg border border-glass-border glass-soft bg-surface shadow-sm',
        className,
      )}
    >
      {items.map((it) => {
        const on = it.value === value;
        return (
          <button
            key={it.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => {
              onValueChange(it.value);
            }}
            className={cn(
              'flex min-h-13 w-full cursor-pointer items-center justify-between gap-3 px-4 py-2 text-left text-[15px] text-1',
              'transition-colors duration-(--dur-fast) hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none',
              on && 'font-medium',
            )}
          >
            {it.label}
            {on ? (
              <svg
                aria-hidden
                viewBox="0 0 24 24"
                className={cn(
                  'size-5 shrink-0 fill-none stroke-current stroke-[2.25]',
                  tone === 'danger' ? 'text-danger' : 'text-primary',
                )}
              >
                <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
