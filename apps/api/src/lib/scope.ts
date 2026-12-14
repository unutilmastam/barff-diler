import { and, eq, inArray, or, type SQL } from 'drizzle-orm';
import type { OrderStatus } from '@barff/shared';
import * as s from '../db/schema';
import type { AuthContext } from '../plugins/auth';
import { AppError } from './errors';

/**
 * Ma'lumot darajasidagi filtrlar (docs/07 §1, v2: docs/00 §3-5).
 * Route RBAC'dan keyin ham har bir so'rov shu shartlar bilan cheklanadi:
 * Diler (AGENT) — o'zi olgan buyurtmalar, kuryer — o'ziga biriktirilgan, omborchi — ombor navbati,
 * VENDOR — zavod ma'lumotlarini umuman ko'rmaydi (docs/09).
 */

/**
 * Omborchi ko'radigan holatlar (v2): NEW ham — admin kutmasdan qabul qiladi;
 * READY/ASSIGNED/FAILED — kuryerga berish va qaytarish. B51: ombordan chiqqanlari ham
 * (ACCEPTED, ON_THE_WAY, DELIVERED, REJECTED) — "Yuborilganlar" tarixi, faqat ko'rish
 * (o'tishlarni order-machine rol bo'yicha cheklaydi).
 */
export const WAREHOUSE_VISIBLE_STATUSES = [
  'NEW',
  'CONFIRMED',
  'PICKING',
  'PICK_ISSUE',
  'READY',
  'ASSIGNED',
  'FAILED',
  'ACCEPTED',
  'ON_THE_WAY',
  'DELIVERED',
  'REJECTED',
] as const satisfies readonly OrderStatus[];

/** `orders` jadvali uchun WHERE sharti. `undefined` — cheklovsiz (ADMIN, MANAGER, ACCOUNTANT, OWNER). */
export function orderScope(auth: AuthContext): SQL | undefined {
  switch (auth.role) {
    case 'AGENT':
      return eq(s.orders.agentId, auth.userId);
    case 'COURIER':
      return eq(s.orders.courierId, auth.userId);
    case 'WAREHOUSE':
      return inArray(s.orders.status, [...WAREHOUSE_VISIBLE_STATUSES]);
    case 'ADMIN':
    case 'MANAGER':
    case 'ACCOUNTANT':
    case 'OWNER':
      return undefined;
    case 'VENDOR':
      throw AppError.forbidden();
  }
}

/** Qo'shimcha shart bilan birlashtirish: `where(scopedOrders(auth, eq(orders.id, id)))`. */
export function scopedOrders(
  auth: AuthContext,
  ...conditions: (SQL | undefined)[]
): SQL | undefined {
  return and(orderScope(auth), ...conditions);
}

/**
 * `shops` uchun WHERE sharti. Diler: `agent_can_see_all_shops=true` (qaror, SAVOLLAR #37) bo'lsa
 * hammasi, aks holda faqat o'zi qo'shgan yoki o'ziga biriktirilgan magazinlar.
 */
export function shopScope(auth: AuthContext, agentCanSeeAllShops: boolean): SQL | undefined {
  switch (auth.role) {
    case 'AGENT':
      return agentCanSeeAllShops
        ? undefined
        : or(eq(s.shops.createdBy, auth.userId), eq(s.shops.assignedAgentId, auth.userId));
    case 'ADMIN':
    case 'MANAGER':
    case 'ACCOUNTANT':
    case 'OWNER':
      return undefined;
    case 'WAREHOUSE':
    case 'COURIER':
    case 'VENDOR':
      throw AppError.forbidden();
  }
}
