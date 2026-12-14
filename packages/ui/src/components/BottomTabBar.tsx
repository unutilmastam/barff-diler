import type { MouseEvent } from 'react';
import { SmyMark } from '../brand/SmyMark';
import { cn } from '../lib/cn';
import type { NavItem } from './nav';
import { useUiStrings } from '../lib/ui-strings';

export interface BottomTabBarProps {
  items: readonly NavItem[];
  activeKey: string;
  /** Havola bosilganda: SPA router uchun `e.preventDefault()` + navigate qilish mumkin. */
  onSelect?: (key: string, event: MouseEvent<HTMLElement>) => void;
  className?: string;
  'aria-label'?: string;
  /** SMY belgisi turi (docs/15 §B). Belgi har doim bor — olib tashlab bo'lmaydi. */
  smyVariant?: 'mark' | 'full';
  /**
   * B33: `accent` — yumaloq burchakli panel, faol bo'lim to'liq rangli kapsulada (Kuryer).
   * `plain` — oddiy v5 panel (och kapsula).
   */
  variant?: 'plain' | 'accent';
}

/**
 * Telefon pastki paneli (4–5 ta bo'lim): pastga yopishgan oq panel, yuqorida nozik chegara
 * (Dizayn v5). Faol bo'lim — och ko'k kapsula + ko'k ikonka/matn. iPhone safe-area hisobda.
 */
export function BottomTabBar({
  items,
  activeKey,
  onSelect,
  className,
  'aria-label': ariaLabel,
  smyVariant = 'mark',
  variant = 'plain',
}: BottomTabBarProps) {
  const ui = useUiStrings();
  const accent = variant === 'accent';
  return (
    <nav
      aria-label={ariaLabel ?? ui.mainMenu}
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 flex [html[data-keyboard]_&]:hidden justify-around',
        'bg-surface px-1.5 pb-[calc(var(--safe-bottom)+var(--smy-strip))]',
        // B34: panel ostidagi oq "etak" — tizim pastda joy qoldirsa ham panel ekran chetiga
        // yopishgan ko'rinadi (iOS 26).
        'after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-(--tabbar-h) after:bg-surface',
        accent ? 'rounded-t-2xl pt-1 shadow-lg' : 'border-t border-border pt-1.5 shadow-tabbar',
        className,
      )}
    >
      {items.map((it) => {
        const active = it.key === activeKey;
        const cls = cn(
          'group relative flex min-h-11 min-w-15 flex-col items-center justify-center gap-[3px] rounded-md px-1 pt-0.5 pb-0.5 text-[11px] leading-none',
          'transition-colors duration-(--dur) cursor-pointer [&_svg]:size-[22px] [&_svg]:transition-transform [&_svg]:duration-(--dur)',
          'focus-visible:shadow-ring focus-visible:outline-none active:[&_svg]:scale-90',
          active
            ? 'font-semibold text-primary [&_svg]:stroke-2'
            : 'font-medium text-2 hover:text-1',
        );
        const content = (
          <>
            {/* Faol bo'lim: ikonka och ko'k kapsula ichida. */}
            <span
              className={cn(
                'relative grid h-7.5 w-12 place-items-center rounded-full transition-[background-color,box-shadow,color] duration-(--dur)',
                active &&
                  (accent
                    ? 'w-14 bg-grad-primary text-on-primary shadow-primary'
                    : 'bg-primary-soft text-primary'),
              )}
            >
              {it.icon}
              {it.badge ? (
                <span className="absolute -top-1.5 -right-2.5 grid h-4.5 min-w-4.5 place-items-center rounded-full border-2 border-surface bg-danger px-1 text-[10px] leading-none font-bold text-fg-inverse tabular-nums">
                  {it.badge > 99 ? '99+' : it.badge}
                  <span className="sr-only"> {ui.newItems}</span>
                </span>
              ) : null}
            </span>
            {it.label}
          </>
        );
        return it.href ? (
          <a
            key={it.key}
            href={it.href}
            aria-current={active ? 'page' : undefined}
            className={cls}
            onClick={(e) => onSelect?.(it.key, e)}
          >
            {content}
          </a>
        ) : (
          <button
            key={it.key}
            type="button"
            aria-current={active ? 'page' : undefined}
            className={cls}
            onClick={(e) => onSelect?.(it.key, e)}
          >
            {content}
          </button>
        );
      })}
      {/* O'ng pastki burchak, tugmalar OSTIDAGI bo'sh polosada (--smy-strip / iPhone safe-area):
          hech bir tugma, ikonka yoki yozuv bilan kesishmaydi — e2e/tests/smy-mark.spec.ts. */}
      <SmyMark
        variant={smyVariant}
        className="absolute right-4 bottom-[calc(var(--safe-bottom)+1px)]"
      />
    </nav>
  );
}
