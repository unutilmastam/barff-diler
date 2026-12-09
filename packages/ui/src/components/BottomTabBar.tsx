import type { MouseEvent } from 'react';
import { SmyMark } from '../brand/SmyMark';
import { cn } from '../lib/cn';
import type { NavItem } from './nav';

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
  'aria-label': ariaLabel = 'Asosiy menyu',
  smyVariant = 'mark',
}: BottomTabBarProps) {
  return (
    <nav
      aria-label={ariaLabel}
      className={cn(
        'glass fixed inset-x-0 bottom-0 z-40 flex justify-around border-t border-border px-2 pt-2 pb-[max(var(--safe-bottom),var(--smy-strip))]',
        className,
      )}
    >
      {items.map((it) => {
        const active = it.key === activeKey;
        const cls = cn(
          'relative flex min-h-11 min-w-16 flex-col items-center gap-1 rounded-md px-2 py-1 text-[10.5px] font-medium tracking-[0.01em]',
          'transition-colors duration-(--dur) cursor-pointer [&_svg]:size-[22px]',
          active ? 'text-primary [&_svg]:stroke-[2.1]' : 'text-3 hover:text-1',
        );
        const content = (
          <>
            <span className="relative">
              {it.icon}
              {it.badge ? (
                <span className="absolute -top-1 -right-2.5 grid h-4.5 min-w-4.5 place-items-center rounded-full border-2 border-surface bg-juice-granat px-1 text-[10px] font-bold text-fg-inverse tabular-nums">
                  {it.badge > 99 ? '99+' : it.badge}
                  <span className="sr-only"> ta yangi</span>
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
