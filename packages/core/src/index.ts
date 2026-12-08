import './i18n/types';

// API
export { ApiRequestError, isApiError } from './api/errors';
export { http, type HttpOptions } from './api/http';
export { errorMessage } from './api/messages';

// Auth
export { CoreProvider, useAppInfo, useAuth, useSession } from './auth/context';
export { AuthSession, type AuthState, type AuthStatus } from './auth/session';

// Obuna (docs/09)
export {
  LICENSE_POLL_MS,
  formatIsoDay,
  formatTashkentDate,
  licensePaymentsQuery,
  licenseStatusQuery,
  openReceipt,
} from './license/api';
export {
  LICENSE_ADMIN_ROLES,
  LicenseBanner,
  LicenseSuspendedView,
  isLicenseAdmin,
} from './license/LicenseViews';
export {
  LicenseStateBadge,
  LicenseStatusCard,
  SubscriptionPaymentList,
  type LicenseStatusCardProps,
  type SubscriptionPaymentListProps,
} from './license/LicenseCards';
export { useLicense, type LicenseState } from './license/useLicense';

// i18n
export {
  DEFAULT_LOCALE,
  initI18n,
  isLocale,
  LOCALE_LABELS,
  LOCALE_STORAGE_KEY,
  setLocale,
  storedLocale,
  type Messages,
} from './i18n';

// Router va ilova
export { BarffApp, createBarffApp, type BarffAppContext } from './BarffApp';
export { activeNavKey, AppLayout } from './router/AppLayout';
export {
  buildRouteTree,
  createAppRouter,
  type AppRouter,
  type RouterContext,
} from './router/createAppRouter';
export {
  allNavItems,
  staticPrefix,
  useAppDefinition,
  visibleGroups,
  type AppDefinition,
  type AppExtraRoute,
  type AppNavGroup,
  type AppNavItem,
  type NavLabelKey,
} from './router/definition';
export { redirectIfAuthenticated, requireAppUser, safeRedirect } from './router/guards';

// Sahifalar
export { ChangePasswordForm } from './pages/ChangePasswordForm';
export { ComingSoonPage } from './pages/ComingSoonPage';
export { LoginPage } from './pages/LoginPage';
export { NotFoundPage } from './pages/NotFoundPage';
export { ProfilePage } from './pages/ProfilePage';
export { SettingsPage } from './pages/SettingsPage';
export { WrongAppPage } from './pages/WrongAppPage';
export { APP_VERSION } from './version';

// Katalog formatlash
export { pickName, useCatalogFormat, volumeParts } from './catalog';
