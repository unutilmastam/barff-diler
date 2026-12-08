import type { MouseEvent, ReactNode } from 'react';
import { SmyMark } from '../brand/SmyMark';
import { cn } from '../lib/cn';
import type { NavItem } from './nav';

export interface SidebarGroup {
  title?: string;
  items: readonly NavItem[];
}

export interface SidebarProps {
  groups: readonly SidebarGroup[];
  activeKey: string;
  /** Havola bosilganda: SPA router uchun `e.preventDefault()` + navigate qilish mumkin. */
  onSelect?: (key: string, event: MouseEvent<HTMLElement>) => void;
  /** Ixcham rail (76px, faqat ikonka) — planshet portret. */
  collapsed?: boolean;
  header?: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** SMY belgisi turi (docs/15 §B): sidebar'ning eng pastida, chapda. Olib tashlab bo'lmaydi. */
  smyVariant?: 'mark' | 'full';
}

/** Admin chap paneli — to'q yashil fon (preview.html). */
export function Sidebar({
  groups,
  activeKey,
  onSelect,
  collapsed = false,
  header,
  footer,
  className,
  smyVariant = 'mark',
}: SidebarProps) {
  return (
    <aside
      data-collapsed={collapsed || undefined}
      className={cn(
        'flex h-full shrink-0 flex-col gap-1 overflow-y-auto bg-brf-950 px-3 py-4.5 text-brf-200 pt-[max(var(--safe-top),18px)]',
        'transition-[width] duration-(--dur-slow) ease-out',
        collapsed ? 'w-(--sidebar-w-collapsed) items-center' : 'w-(--sidebar-w)',
        className,
      )}
    >
      {header ? <div className={cn('mb-4', collapsed ? 'px-0' : 'px-2')}>{header}</div> : null}
      <nav aria-label="Bo‘limlar" className="flex flex-1 flex-col gap-1">
        {groups.map((g, gi) => (
          <div key={g.title ?? gi} className="flex flex-col gap-1">
            {g.title && !collapsed ? (
              <div className="px-3 pt-3.5 pb-1.5 text-[10.5px] font-bold tracking-[0.08em] text-brf-400/80 uppercase">
                {g.title}
              </div>
            ) : g.title ? (
              <div aria-hidden className="mx-auto my-2 h-px w-8 bg-brf-800" />
            ) : null}
            {g.items.map((it) => {
              const active = it.key === activeKey;
              const cls = cn(
                'relative flex h-11 cursor-pointer items-center gap-3 rounded-md text-[13.5px] font-semibold',
                'transition-colors duration-(--dur) [&_svg]:size-5 [&_svg]:shrink-0',
                collapsed ? 'w-11 justify-center' : 'px-3',
                active
                  ? 'bg-brf-500/16 text-fg-inverse shadow-[inset_3px_0_0_var(--brf-400)]'
                  : 'text-brf-300 hover:bg-brf-500/8 hover:text-brf-100',
              );
              const content = (
                <>
                  {it.icon}
                  {collapsed ? (
                    <span className="sr-only">{it.label}</span>
                  ) : (
                    <span className="truncate">{it.label}</span>
                  )}
                  {it.badge ? (
                    <span
                      className={cn(
                        'rounded-sm bg-brf-500 px-1.75 py-0.5 text-[11px] font-extrabold text-brf-950 tabular-nums',
                        collapsed ? 'absolute -top-1 -right-1' : 'ml-auto',
                      )}
                    >
                      {it.badge}
                    </span>
                  ) : null}
                </>
              );
              return it.href ? (
                <a
                  key={it.key}
                  href={it.href}
                  title={collapsed ? it.label : undefined}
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
                  title={collapsed ? it.label : undefined}
                  aria-current={active ? 'page' : undefined}
                  className={cls}
                  onClick={(e) => onSelect?.(it.key, e)}
                >
                  {content}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      {footer ? <div className="mt-4">{footer}</div> : null}
      <SmyMark
        variant={smyVariant}
        className={cn(
          'mt-3 shrink-0 pb-[max(var(--safe-bottom),0px)]',
          collapsed ? 'self-center' : 'self-start px-3',
        )}
      />
    </aside>
  );
}
