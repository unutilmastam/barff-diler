import type { ROLE_VALUES } from './enums';

/**
 * Foydalanuvchi rollari — docs/02-JARAYON-VA-ROLLAR.md §1.
 * Bitta foydalanuvchi — bitta rol.
 */
export const Role = {
  DEALER: 'DEALER',
  ADMIN: 'ADMIN',
  MANAGER: 'MANAGER',
  WAREHOUSE: 'WAREHOUSE',
  COURIER: 'COURIER',
  OWNER: 'OWNER',
} as const satisfies Record<(typeof ROLE_VALUES)[number], string>;

export type Role = (typeof Role)[keyof typeof Role];

export const ROLES = Object.values(Role) as readonly Role[];
