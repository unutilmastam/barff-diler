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

/**
 * Telefon pastki paneli (4–5 ta bo'lim): ekran ustida "suzib" turgan shaffof shisha kapsula
 * (Dizayn v4). Faol bo'lim — yonib turgan yashil gradient kapsula + nur. iPhone safe-area hisobda.
 */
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
        'glass fixed inset-x-2.5 bottom-[max(calc(var(--safe-bottom)-6px),8px)] z-40 flex [html[data-keyboard]_&]:hidden justify-around',
        'sm:inset-x-[max(12px,calc(50%-280px))] rounded-[26px] border border-glass-border px-1.5 pt-1.5 pb-(--smy-strip) shadow-tabbar',
        className,
      )}
    >
      {items.map((it) => {
        const active = it.key === activeKey;
        const cls = cn(
          'group relative flex min-h-11 min-w-15 flex-col items-center justify-center gap-[3px] rounded-[18px] px-1 pt-0.5 pb-0.5 text-[10.5px] leading-none tracking-[0.01em]',
          'transition-colors duration-(--dur) cursor-pointer [&_svg]:size-[22px] [&_svg]:transition-transform [&_svg]:duration-(--dur)',
          'focus-visible:shadow-ring focus-visible:outline-none active:[&_svg]:scale-90',
          active
            ? 'font-bold text-primary [&_svg]:stroke-[2.2]'
            : 'font-medium text-3 hover:text-1 [&_svg]:stroke-[1.8]',
        );
        const content = (
          <>
            {/* Faol bo'lim: ikonka yonib turgan yashil kapsula ichida. */}
            <span
              className={cn(
                'relative grid h-7.5 w-12 place-items-center rounded-full transition-[background-color,box-shadow,color] duration-(--dur)',
                active && 'bg-grad-primary text-on-primary shadow-primary',
              )}
            >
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
      <SmyMark variant={smyVariant} className="absolute right-4 bottom-px" />
    </nav>
  );
}
