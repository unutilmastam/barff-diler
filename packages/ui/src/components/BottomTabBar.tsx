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
}

/** Telefon pastki paneli (4–5 ta bo'lim), shisha effekti + safe-area. */
export function BottomTabBar({
  items,
  activeKey,
  onSelect,
  className,
  'aria-label': ariaLabel,
  smyVariant = 'mark',
}: BottomTabBarProps) {
  const ui = useUiStrings();
  return (
    <nav
      aria-label={ariaLabel ?? ui.mainMenu}
      className={cn(
        'glass fixed inset-x-0 bottom-0 z-40 flex [html[data-keyboard]_&]:hidden justify-around rounded-t-lg px-1.5 pt-1 pb-[max(var(--safe-bottom),var(--smy-strip))] shadow-tabbar',
        className,
      )}
    >
      {items.map((it) => {
        const active = it.key === activeKey;
        const cls = cn(
          'group relative flex min-h-11 min-w-15 flex-col items-center justify-center gap-[3px] rounded-md px-1 pt-1.5 pb-0.5 text-[10.5px] leading-none tracking-[0.01em]',
          'transition-colors duration-(--dur) cursor-pointer [&_svg]:size-[23px] [&_svg]:transition-transform [&_svg]:duration-(--dur)',
          'focus-visible:shadow-ring focus-visible:outline-none',
          active
            ? 'icon-duo icon-glow font-bold text-primary [&_svg]:stroke-[2.2] [&_svg]:-translate-y-px'
            : 'font-medium text-3 hover:text-1 [&_svg]:stroke-[1.8]',
        );
        const content = (
          <>
            {/* Faol bo'lim: tepada yonib turgan ingichka chiziq. */}
            <span
              aria-hidden
              className={cn(
                'absolute -top-1 left-1/2 h-[3px] w-7 -translate-x-1/2 rounded-b-full bg-grad-primary transition-opacity duration-(--dur)',
                'shadow-[0_2px_10px_var(--primary-ring)]',
                active ? 'opacity-100' : 'opacity-0',
              )}
            />
            <span className="relative grid place-items-center">
              {it.icon}
              {it.badge ? (
                <span className="absolute -top-1.5 -right-2.5 grid h-4.5 min-w-4.5 place-items-center rounded-full border-2 border-surface bg-grad-red px-1 text-[10px] leading-none font-bold text-fg-inverse tabular-nums shadow-glow-red">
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
        className="absolute right-3 bottom-[max(calc(var(--safe-bottom)-var(--smy-strip)),2px)]"
      />
    </nav>
  );
}
