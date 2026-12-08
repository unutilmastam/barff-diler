import { canUseApp, type AppInfo } from '@barff/shared';
import { redirect } from '@tanstack/react-router';
import type { AuthSession } from '../auth/session';

/**
 * Faqat ichki yo'l (`/orders/5`) — ochiq redirect hujumidan himoya:
 * `//evil.com`, `https://...`, `/\\evil` rad etiladi.
 */
export function safeRedirect(target: unknown, fallback = '/'): string {
  if (typeof target !== 'string' || !target.startsWith('/')) return fallback;
  if (target.startsWith('//') || target.startsWith('/\\')) return fallback;
  return target;
}

/** Himoyalangan bo'limlar: kirmagan — /login, boshqa rol — /wrong-app, parol majburiy — /change-password. */
export async function requireAppUser(
  session: AuthSession,
  app: AppInfo,
  location: { href: string; pathname: string },
): Promise<void> {
  await session.bootstrap();
  const user = session.user;
  if (!user) {
    throw redirect({ to: '/login', search: { redirect: location.href } });
  }
  if (!canUseApp(app.id, user.role)) throw redirect({ to: '/wrong-app' });
  if (user.mustChangePassword) throw redirect({ to: '/change-password' });
}

/** /login: allaqachon kirgan bo'lsa — kerakli joyga. */
export async function redirectIfAuthenticated(
  session: AuthSession,
  app: AppInfo,
  target: unknown,
): Promise<void> {
  await session.bootstrap();
  const user = session.user;
  if (!user) return;
  if (!canUseApp(app.id, user.role)) throw redirect({ to: '/wrong-app' });
  if (user.mustChangePassword) throw redirect({ to: '/change-password' });
  throw redirect({ href: safeRedirect(target) });
}
