import { AppShell, Logo, PageHeaderAccessory, UserAvatar, type ShellNavItem } from '@barff/ui';
import { Link, Outlet, useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { Settings } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppInfo, useAuth } from '../auth/context';
import { pageMessagesReady } from '../i18n';
import { useLicense } from '../license/useLicense';
import { installBannerSnoozed, isIOS, isStandalone } from '../pwa/env';
// Obuna ko'rinishlari kamdan-kam kerak — alohida chunk (docs/15 §C).
// Matnlari uz-pages da — chunk bilan birga kutiladi.
const licenseViews = () =>
  Promise.all([import('../license/LicenseViews'), pageMessagesReady()]).then(([m]) => m);
const LicenseBanner = lazy(() => licenseViews().then((m) => ({ default: m.LicenseBanner })));
const LicenseSuspendedView = lazy(() =>
  licenseViews().then((m) => ({ default: m.LicenseSuspendedView })),
);
// Qo'ng'iroqcha (B16) — alohida chunk; matnlari uz-pages da.
const NotificationBell = lazy(() =>
  Promise.all([import('../notifications/NotificationBell'), pageMessagesReady()]).then(([m]) => ({
    default: m.NotificationBell,
  })),
);
// iPhone o'rnatish banneri (docs/08 §5) — faqat Safari'da, alohida chunk.
const InstallBanner = lazy(() =>
  Promise.all([import('../pwa/InstallBanner'), pageMessagesReady()]).then(([m]) => ({
    default: m.InstallBanner,
  })),
);
// B54: ichki chat — sarlavha belgisi va tepadan tushadigan xabar (alohida chunk).
const chatHeader = () =>
  Promise.all([import('../chat/ChatHeader'), pageMessagesReady()]).then(([m]) => m);
const ChatButton = lazy(() => chatHeader().then((m) => ({ default: m.ChatButton })));
const ChatWatcher = lazy(() => chatHeader().then((m) => ({ default: m.ChatWatcher })));
// B115: o'ng menyu paneli (Admin, telefon) — birinchi bosilganda yuklanadi.
const MenuDrawer = lazy(() =>
  Promise.all([import('./MenuDrawer'), pageMessagesReady()]).then(([m]) => ({
    default: m.MenuDrawer,
  })),
);
const HeaderThemeButton = lazy(() =>
  Promise.all([import('./HeaderThemeButton'), pageMessagesReady()]).then(([m]) => ({
    default: m.HeaderThemeButton,
  })),
);
import { staticPrefix, useAppDefinition, visibleGroups } from './definition';

/** Ichki yo'l mos keladigan eng uzun menyu bandi (`/orders/5` → `orders`). */
export function activeNavKey(pathname: string, items: readonly { key: string; to: string }[]) {
  let best: { key: string; len: number } | null = null;
  for (const it of items) {
    const match =
      it.to === '/' ? pathname === '/' : pathname === it.to || pathname.startsWith(`${it.to}/`);
    if (match && (!best || it.to.length > best.len)) best = { key: it.key, len: it.to.length };
  }
  return best?.key ?? '';
}

/** Admin → Obuna sahifasi yo'li (banner "Batafsil" havolasi). */
const SUBSCRIPTION_PATH = '/subscription';

/** Himoyalangan bo'limlar karkasi: rolga mos menyu + sahifa. */
export function AppLayout() {
  const { t, i18n } = useTranslation();
  const { user, status } = useAuth();
  const app = useAppInfo();
  const def = useAppDefinition();
  const router = useRouter();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const license = useLicense();
  const [showInstallBanner] = useState(() => isIOS() && !isStandalone() && !installBannerSnoozed());
  const [menu, setMenu] = useState<boolean | null>(null);
  const closeMenu = useCallback(() => {
    setMenu(false);
  }, []);

  // B113: SMY Control yoqgan dizaynlar — kelgach saqlanadi va darhol qo'llanadi.
  const designs = license.status?.designs;
  const appId = def.id;
  useEffect(() => {
    if (!designs) return;
    void licenseViews().then((m) => {
      m.applyDesignPolicy(designs, appId);
    });
  }, [designs, appId]);

  // Yangi yil bezagi (SMY Control yoqadi) — alohida bo'lak, faqat yoqilganda yuklanadi.
  const newYear = license.status?.newYear === true;
  const lang = i18n.language;
  useEffect(() => {
    if (!newYear) return;
    let stop: (() => void) | undefined;
    let alive = true;
    void import('../festive/newYear').then((m) => {
      if (alive) stop = m.startAppNewYear(lang);
    });
    return () => {
      alive = false;
      stop?.();
    };
  }, [newYear, lang]);

  // Sessiya tugasa (refresh rad etildi) — login sahifasiga.
  useEffect(() => {
    if (status === 'anonymous') void navigate({ to: '/login', replace: true });
  }, [status, navigate]);

  const base = router.basepath === '/' ? '' : router.basepath.replace(/\/$/, '');
  const groups = visibleGroups(def, user?.role, license.status).map((g) => ({
    ...(g.title ? { title: t(g.title) } : {}),
    items: g.items.map<ShellNavItem & { to: string }>((it) => ({
      key: it.key,
      label: t(it.label),
      icon: it.icon,
      href: `${base}${it.to === '/' ? '/' : it.to}`,
      to: it.to,
      ...(it.primary ? { primary: true } : {}),
    })),
  }));
  const flat = groups.flatMap((g) => g.items);
  const tabs = def.tabs ? def.tabs.flatMap((k) => flat.filter((it) => it.key === k)) : undefined;

  // Obuna to'xtatilgan (docs/09 §3) — butun ilova o'rniga SuspendedScreen.
  if (license.suspended) {
    return (
      <Suspense fallback={null}>
        <LicenseSuspendedView license={license} />
      </Suspense>
    );
  }
  const bannerState = license.status?.state;
  const showBanner = bannerState === 'EXPIRING' || bannerState === 'GRACE';

  const HeaderStart = def.headerStart;
  const HeaderEnd = def.headerEnd;
  const bell = (
    <>
      {HeaderStart ? <HeaderStart /> : null}
      {/* B54: chat → (mavzu) → qo'ng'iroqcha → rasm. */}
      <Suspense fallback={null}>
        <ChatButton />
        {def.themeButton === false ? null : <HeaderThemeButton />}
        <NotificationBell />
      </Suspense>
      {def.menuDrawer ? (
        <button
          type="button"
          aria-label={t('common.more')}
          aria-haspopup="dialog"
          aria-expanded={menu === true}
          onClick={() => {
            setMenu(true);
          }}
          className="ui-burger ui-menu-chip grid size-11 shrink-0 place-items-center rounded-full text-1 focus-visible:shadow-ring focus-visible:outline-none md:hidden"
        >
          <span aria-hidden className="flex w-5 flex-col items-end gap-[4px]">
            <span className="h-[2.5px] w-5 rounded-full bg-current" />
            <span className="h-[2.5px] w-3 rounded-full bg-primary" />
            <span className="h-[2.5px] w-4 rounded-full bg-current" />
          </span>
        </button>
      ) : null}
      {HeaderEnd ? (
        <HeaderEnd />
      ) : def.headerAvatar && user ? (
        <Link
          to="/settings"
          aria-label={t('settings.title')}
          title={t('settings.title')}
          className="grid size-11 shrink-0 place-items-center rounded-full focus-visible:shadow-ring focus-visible:outline-none"
        >
          <UserAvatar name={user.fullName} src={user.avatarUrl} className="size-11 text-sm" />
        </Link>
      ) : null}
    </>
  );

  const activeKey = activeNavKey(pathname, [
    ...flat,
    ...(def.routes ?? []).flatMap((r) =>
      r.navKey ? [{ key: r.navKey, to: staticPrefix(r.path) }] : [],
    ),
  ]);

  const subscriptionPage = [...flat, ...(def.routes ?? []).map((r) => ({ to: r.path }))].some(
    (it) => it.to === SUBSCRIPTION_PATH,
  );

  const userCard = user ? (
    <Link
      to="/settings"
      className="flex items-center gap-3 rounded-md p-2 text-sidebar-fg transition-colors duration-(--dur) hover:bg-sidebar-hover focus-visible:shadow-ring focus-visible:outline-none"
    >
      <UserAvatar name={user.fullName} src={user.avatarUrl} className="size-9 text-sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-sidebar-fg">{user.fullName}</span>
        <span className="block truncate text-xs text-sidebar-muted">{t(`roles.${user.role}`)}</span>
      </span>
      <Settings aria-hidden className="size-4 text-sidebar-muted" />
      <span className="sr-only">{t('settings.title')}</span>
    </Link>
  ) : null;

  const railCard = user ? (
    <Link
      to="/settings"
      title={t('settings.title')}
      className="mx-auto grid size-11 place-items-center rounded-full focus-visible:shadow-ring focus-visible:outline-none"
    >
      <UserAvatar name={user.fullName} src={user.avatarUrl} className="size-11 text-sm" />
      <span className="sr-only">{t('settings.title')}</span>
    </Link>
  ) : null;

  return (
    <AppShell
      groups={groups}
      {...(tabs ? { tabs } : {})}
      {...(def.tabBar ? { tabBarVariant: def.tabBar } : {})}
      {...(def.tabletTabs ? { tabletTabs: true } : {})}
      activeKey={activeKey}
      onNavigate={(item) => {
        const target = flat.find((it) => it.key === item.key);
        if (target) void navigate({ to: target.to });
      }}
      moreLabel={t('common.more')}
      {...(def.phoneOnly ? { phoneOnly: true, phoneOnlyNote: t('common.phoneOnly') } : {})}
      sidebarHeader={
        def.sidebarBrand ? (
          <def.sidebarBrand />
        ) : (
          <div className="flex items-center gap-3">
            <Logo className="h-11" />
            <span className="min-w-0">
              <span className="block font-heading text-[15px] text-sidebar-fg">BARFF</span>
              <span className="block truncate text-xs text-sidebar-muted">{app.name}</span>
            </span>
          </div>
        )
      }
      railHeader={
        <span
          title={app.name}
          className={
            def.sidebarBrand
              ? 'grid size-11 place-items-center [&_svg]:size-10'
              : 'grid size-11 place-items-center rounded-md bg-primary text-on-primary [&_svg]:size-5.5'
          }
        >
          {def.icon}
          <span className="sr-only">{app.name}</span>
        </span>
      }
      sidebarFooter={
        def.sidebarNote ? (
          <>
            <def.sidebarNote />
            {userCard}
          </>
        ) : (
          userCard
        )
      }
      railFooter={railCard}
    >
      {showBanner ? (
        <Suspense fallback={null}>
          <LicenseBanner
            status={license.status}
            role={user?.role}
            {...(subscriptionPage && pathname !== SUBSCRIPTION_PATH
              ? { detailsTo: SUBSCRIPTION_PATH }
              : {})}
          />
        </Suspense>
      ) : null}
      {def.layoutExtra ? <def.layoutExtra /> : null}
      {menu !== null ? (
        <Suspense fallback={null}>
          <MenuDrawer open={menu} onClose={closeMenu} groups={groups} activeKey={activeKey} />
        </Suspense>
      ) : null}
      <Suspense fallback={null}>
        <ChatWatcher />
      </Suspense>
      {showInstallBanner ? (
        <Suspense fallback={null}>
          <InstallBanner />
        </Suspense>
      ) : null}
      <PageHeaderAccessory value={bell}>
        {/* Sahifa o'tishi animatsiyasi (prefers-reduced-motion — o'chadi). */}
        <div key={pathname} className="motion-safe:animate-page">
          <Outlet />
        </div>
      </PageHeaderAccessory>
    </AppShell>
  );
}
