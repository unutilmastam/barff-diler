import { Role } from './roles';

/** 4 ta PWA ilova (docs/00 §2; SMY — B110 dan alohida tizim, smy.itcode.uz). */
export const APP_IDS = ['admin', 'diler', 'ombor', 'kuryer'] as const;
export type AppId = (typeof APP_IDS)[number];

export interface AppInfo {
  id: AppId;
  name: string;
  /** Ilova yo'li (`/diler/`). */
  base: string;
  roles: readonly Role[];
  /** Portal (`/`) ro'yxatida ko'rsatiladimi. */
  inPortal: boolean;
}

export const APPS: Readonly<Record<AppId, AppInfo>> = {
  admin: {
    id: 'admin',
    name: 'BARFF Admin',
    base: '/admin/',
    roles: [Role.ADMIN, Role.MANAGER, Role.ACCOUNTANT, Role.OWNER],
    inPortal: true,
  },
  diler: { id: 'diler', name: 'BARFF Agent', base: '/diler/', roles: [Role.AGENT], inPortal: true },
  ombor: {
    id: 'ombor',
    name: 'BARFF Ombor',
    base: '/ombor/',
    roles: [Role.WAREHOUSE],
    inPortal: true,
  },
  kuryer: {
    id: 'kuryer',
    name: 'BARFF Kuryer',
    base: '/kuryer/',
    roles: [Role.COURIER],
    inPortal: true,
  },
};

/** Portalda ko'rinadigan ilovalar. */
export const PORTAL_APPS: readonly AppInfo[] = Object.values(APPS).filter((a) => a.inPortal);

/** Rol uchun to'g'ri ilova (boshqa ilovaga kirsa — shu yerga havola). */
export function appForRole(role: Role): AppInfo | null {
  return Object.values(APPS).find((a) => a.roles.includes(role)) ?? null;
}

export function canUseApp(appId: AppId, role: Role): boolean {
  return APPS[appId].roles.includes(role);
}
