import { Role } from './roles';

/** 4 ta PWA ilova (docs/01 §1). Har biri faqat o'z rollarini kiritadi. */
export const APP_IDS = ['mijoz', 'admin', 'ombor', 'kuryer'] as const;
export type AppId = (typeof APP_IDS)[number];

export interface AppInfo {
  id: AppId;
  name: string;
  /** Ilova yo'li (`/mijoz/`). */
  base: string;
  roles: readonly Role[];
}

export const APPS: Readonly<Record<AppId, AppInfo>> = {
  mijoz: { id: 'mijoz', name: 'BARFF Diler', base: '/mijoz/', roles: [Role.DEALER] },
  admin: {
    id: 'admin',
    name: 'BARFF Admin',
    base: '/admin/',
    roles: [Role.ADMIN, Role.MANAGER, Role.OWNER],
  },
  ombor: { id: 'ombor', name: 'BARFF Ombor', base: '/ombor/', roles: [Role.WAREHOUSE] },
  kuryer: { id: 'kuryer', name: 'BARFF Kuryer', base: '/kuryer/', roles: [Role.COURIER] },
};

/** Rol uchun to'g'ri ilova (boshqa ilovaga kirsa — shu yerga havola). */
export function appForRole(role: Role): AppInfo {
  const app = Object.values(APPS).find((a) => a.roles.includes(role));
  if (!app) throw new Error(`Rol uchun ilova yo'q: ${role}`);
  return app;
}

export function canUseApp(appId: AppId, role: Role): boolean {
  return APPS[appId].roles.includes(role);
}
