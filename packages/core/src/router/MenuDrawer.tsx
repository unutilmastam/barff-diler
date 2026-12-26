import { cn, IconTile3D, Logo, Switch, UserAvatar, useTheme, type ListIconTone } from '@barff/ui';
import { Link } from '@tanstack/react-router';
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useAppInfo, useAuth } from '../auth/context';

export interface MenuDrawerItem {
  key: string;
  label: string;
  icon: ReactNode;
  to: string;
}
export interface MenuDrawerGroup {
  title?: string;
  items: readonly MenuDrawerItem[];
}

/** Har bo'lim o'z rangida (B78 3D plitkalar). Noma'lum kalit — navbat bilan. */
const TONE: Record<string, ListIconTone> = {
  dashboard: 'primary',
  orders: 'indigo',
  debts: 'warning',
  dispatch: 'sky',
  invoices: 'teal',
  bonuses: 'pink',
  analytics: 'violet',
  warehouse: 'success',
  tracking: 'danger',
  activity: 'info',
  shopMap: 'teal',
  products: 'success',
  priceLists: 'warning',
  shops: 'sky',
  agents: 'violet',
  couriers: 'indigo',
  finance: 'success',
  reports: 'primary',
  users: 'pink',
  systemSettings: 'neutral',
  telegram: 'sky',
  audit: 'neutral',
  subscription: 'success',
  settings: 'neutral',
};
const CYCLE: readonly ListIconTone[] = ['primary', 'violet', 'teal', 'pink', 'warning', 'sky'];

/**
 * B115 (Admin, telefon): o'ng tomondagi shisha menyu paneli — sarlavhadagi uch chiziqcha tugmasidan
 * yuqori-o'ng burchakdan "oqib" ochiladi. Qidiruv, yig'iladigan guruhlar, rangli ikonkalar,
 * hozirgi bo'lim, tungi rejim va profil. Esc / fon / yopish tugmasi bilan yopiladi.
 */
export function MenuDrawer({
  open,
  onClose,
  groups,
  activeKey,
}: {
  open: boolean;
  onClose: () => void;
  groups: readonly MenuDrawerGroup[];
  activeKey: string;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const app = useAppInfo();
  const { resolved, setMode } = useTheme();
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set());
  const [shown, setShown] = useState(false);
  const [mounted, setMounted] = useState(open);
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();

  // Ochilish/yopilish animatsiyasi: `data-open` keyingi kadrda; yopilgach — 320 ms dan keyin olib tashlanadi.
  useEffect(() => {
    if (!open) {
      const raf = requestAnimationFrame(() => {
        setShown(false);
      });
      const timer = window.setTimeout(() => {
        setMounted(false);
      }, 320);
      return () => {
        cancelAnimationFrame(raf);
        window.clearTimeout(timer);
      };
    }
    let raf2 = 0;
    const raf = requestAnimationFrame(() => {
      setMounted(true);
      raf2 = requestAnimationFrame(() => {
        setShown(true);
        panel.current?.focus();
      });
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(raf2);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open && !mounted) return null;

  const q = query.trim().toLocaleLowerCase();
  const visible = groups
    .map((g) => ({
      ...g,
      items: q ? g.items.filter((it) => it.label.toLocaleLowerCase().includes(q)) : g.items,
    }))
    .filter((g) => g.items.length > 0);
  let n = 0;
  const toneOf = (key: string) => TONE[key] ?? CYCLE[n++ % CYCLE.length] ?? 'primary';
  const dark = resolved === 'dark';

  return createPortal(
    <div className="fixed inset-0 z-50" data-open={(open && shown) || undefined} inert={!open}>
      <button
        type="button"
        aria-label={t('menu.close')}
        tabIndex={-1}
        onClick={onClose}
        className="ui-menu-scrim absolute inset-0 cursor-default"
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="ui-menu-panel absolute top-[calc(var(--safe-top)+8px)] right-2 bottom-[calc(var(--safe-bottom)+8px)] flex w-[min(340px,calc(100vw-24px))] flex-col overflow-hidden rounded-3xl outline-none"
      >
        {/* Sarlavha: logo, ilova, yopish */}
        <div className="flex items-center gap-3 px-4 pt-4 pb-3">
          <Logo className="h-10" />
          <span className="min-w-0 flex-1">
            <span id={titleId} className="block font-heading text-[15px] text-1">
              BARFF
            </span>
            <span className="block truncate text-xs text-3">{app.name}</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('menu.close')}
            className="ui-menu-chip grid size-11 shrink-0 place-items-center rounded-full text-2 focus-visible:shadow-ring focus-visible:outline-none"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>

        {/* Qidiruv */}
        <label className="ui-menu-chip mx-4 mb-2 flex h-11 items-center gap-2 rounded-2xl px-3 text-3 focus-within:shadow-ring">
          <Search aria-hidden className="size-4.5 shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            placeholder={t('menu.search')}
            aria-label={t('menu.search')}
            className="min-w-0 flex-1 bg-transparent text-base text-1 outline-none placeholder:text-3"
          />
        </label>

        {/* Guruhlar */}
        <nav aria-label={t('menu.title')} className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {visible.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-3">{t('menu.empty')}</p>
          ) : null}
          {visible.map((g, gi) => {
            const id = g.title ?? String(gi);
            const isClosed = !q && closed.has(id);
            return (
              <section key={id} className="pt-2">
                {g.title ? (
                  <button
                    type="button"
                    aria-expanded={!isClosed}
                    onClick={() => {
                      setClosed((s) => {
                        const next = new Set(s);
                        if (next.has(id)) next.delete(id);
                        else next.add(id);
                        return next;
                      });
                    }}
                    className="flex min-h-9 w-full items-center justify-between rounded-lg px-3 text-[11px] font-semibold tracking-wider text-3 uppercase focus-visible:shadow-ring focus-visible:outline-none"
                  >
                    {g.title}
                    <ChevronDown
                      aria-hidden
                      className={cn(
                        'size-4 transition-transform duration-(--dur)',
                        isClosed && '-rotate-90',
                      )}
                    />
                  </button>
                ) : null}
                {isClosed ? null : (
                  <ul className="flex flex-col gap-0.5">
                    {g.items.map((it, i) => {
                      const active = it.key === activeKey;
                      return (
                        <li
                          key={it.key}
                          className="ui-menu-item"
                          style={{ animationDelay: `${String(Math.min(i, 10) * 18)}ms` }}
                        >
                          <Link
                            to={it.to}
                            onClick={onClose}
                            aria-current={active ? 'page' : undefined}
                            className={cn(
                              'flex min-h-12 items-center gap-3 rounded-2xl px-2 py-1.5 text-[15px] font-medium text-1 transition-colors duration-(--dur) focus-visible:shadow-ring focus-visible:outline-none',
                              active ? 'ui-menu-active' : 'hover:bg-surface-2',
                            )}
                          >
                            <IconTile3D
                              tone={toneOf(it.key)}
                              className="size-9 rounded-xl [&_svg]:size-5"
                            >
                              {it.icon}
                            </IconTile3D>
                            <span className="min-w-0 flex-1 truncate">{it.label}</span>
                            {active ? (
                              <span className="size-2 shrink-0 rounded-full bg-primary">
                                <span className="sr-only">{t('menu.current')}</span>
                              </span>
                            ) : (
                              <ChevronRight aria-hidden className="size-4 shrink-0 text-3" />
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </nav>

        {/* Tungi rejim + profil */}
        <div className="flex flex-col gap-1 border-t border-divider px-2 pt-2 pb-3">
          <label className="flex min-h-12 items-center gap-3 rounded-2xl px-2">
            <IconTile3D tone="indigo" className="size-9 rounded-xl [&_svg]:size-5">
              <MoonGlyph />
            </IconTile3D>
            <span className="flex-1 text-[15px] font-medium text-1">{t('menu.night')}</span>
            <Switch
              checked={dark}
              onCheckedChange={(v) => {
                setMode(v ? 'dark' : 'light');
              }}
              aria-label={t('menu.night')}
            />
          </label>
          {user ? (
            <Link
              to="/settings"
              onClick={onClose}
              aria-label={t('menu.profile')}
              className="ui-menu-chip flex items-center gap-3 rounded-2xl p-2 focus-visible:shadow-ring focus-visible:outline-none"
            >
              <UserAvatar name={user.fullName} src={user.avatarUrl} className="size-10 text-sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-1">{user.fullName}</span>
                <span className="block truncate text-xs text-3">{t(`roles.${user.role}`)}</span>
              </span>
              <ChevronRight aria-hidden className="size-4 text-3" />
            </Link>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function MoonGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" />
    </svg>
  );
}
