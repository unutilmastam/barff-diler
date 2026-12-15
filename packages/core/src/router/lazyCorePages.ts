import { lazyPage } from './lazyPage';

// Kamdan-kam ochiladigan umumiy sahifalar — alohida chunk (login formasi, sozlamalar).
export const LoginPage = lazyPage(() => import('../pages/LoginPage'), 'LoginPage');
export const ChangePasswordPage = lazyPage(
  () => import('../pages/ChangePasswordPage'),
  'ChangePasswordPage',
);
export const SettingsPage = lazyPage(() => import('../pages/SettingsPage'), 'SettingsPage');
export const WrongAppPage = lazyPage(() => import('../pages/WrongAppPage'), 'WrongAppPage');
export const ProfilePage = lazyPage(() => import('../pages/ProfilePage'), 'ProfilePage');
export const NotificationsPage = lazyPage(
  () => import('../notifications/NotificationsPage'),
  'NotificationsPage',
);
export const InstallPage = lazyPage(() => import('../pwa/InstallPage'), 'InstallPage');
// B54: ichki chat — alohida chunk.
export const ChatPage = lazyPage(() => import('../chat/ChatPage'), 'ChatPage');
