import { and, eq, inArray, type SQL } from 'drizzle-orm';
import type { OrderStatus } from '@barff/shared';
import * as s from '../db/schema';
import type { AuthContext } from '../plugins/auth';
import { AppError } from './errors';

/**
 * Ma'lumot darajasidagi filtrlar (docs/07 §1, docs/02 §5).
 * Route RBAC'dan keyin ham har bir so'rov shu shartlar bilan cheklanadi:
 * diler — faqat o'z `dealer_id`, kuryer — faqat o'ziga biriktirilgan, omborchi — yig'ish navbati.
 */

/** Omborchi ko'radigan holatlar: CONFIRMED…READY. */
export const WAREHOUSE_VISIBLE_STATUSES = [
  'CONFIRMED',
  'PICKING',
  'PICK_ISSUE',
  'READY',
] as const satisfies readonly OrderStatus[];

/** DEALER uchun o'z kompaniyasi id; boshqa rol — 403. */
export function requireDealerId(auth: AuthContext): number {
  if (auth.role !== 'DEALER' || auth.dealerId === null) throw AppError.forbidden();
  return auth.dealerId;
}

/** `orders` jadvali uchun WHERE sharti. `undefined` — cheklovsiz (ADMIN, MANAGER, OWNER). */
export function orderScope(auth: AuthContext): SQL | undefined {
  switch (auth.role) {
    case 'DEALER':
      return eq(s.orders.dealerId, requireDealerId(auth));
    case 'COURIER':
      return eq(s.orders.courierId, auth.userId);
    case 'WAREHOUSE':
      return inArray(s.orders.status, [...WAREHOUSE_VISIBLE_STATUSES]);
    case 'ADMIN':
    case 'MANAGER':
    case 'OWNER':
      return undefined;
  }
}

/** Qo'shimcha shart bilan birlashtirish: `where(scoped(auth, eq(orders.id, id)))`. */
export function scopedOrders(
  auth: AuthContext,
  ...conditions: (SQL | undefined)[]
): SQL | undefined {
  return and(orderScope(auth), ...conditions);
}

/** `dealers` / `addresses` / `ledger_entries` kabi dealer_id ustunli jadvallar uchun. */
export function dealerScope(
  auth: AuthContext,
  column: typeof s.addresses.dealerId | typeof s.ledgerEntries.dealerId | typeof s.dealers.id,
): SQL | undefined {
  if (auth.role === 'DEALER') return eq(column, requireDealerId(auth));
  if (auth.role === 'ADMIN' || auth.role === 'MANAGER' || auth.role === 'OWNER') return undefined;
  throw AppError.forbidden();
}
