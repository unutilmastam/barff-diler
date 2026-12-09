import type { ActivityAction } from '@barff/shared';
import type { DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import type { AuthContext } from '../../plugins/auth';

export interface ActivityEntry {
  action: ActivityAction;
  entity: string;
  entityId: string;
  /** Qisqa matn: "Mehrob market — BRF-261208-0042 (504 000)". */
  summary: string;
  amount?: number | null;
  lat?: number | null;
  lng?: number | null;
}

/**
 * Faoliyat jurnali (docs/15 §A2): har muhim amal O'SHA tranzaksiyada yoziladi
 * (`tx` beriladi) — amal bekor bo'lsa, yozuv ham qolmaydi.
 */
export async function logActivity(
  db: DbExecutor,
  auth: Pick<AuthContext, 'userId' | 'role'>,
  e: ActivityEntry,
): Promise<void> {
  await db.insert(s.activityLog).values({
    userId: auth.userId,
    role: auth.role,
    action: e.action,
    entity: e.entity,
    entityId: e.entityId,
    summary: e.summary.slice(0, 255),
    amount: e.amount ?? null,
    lat: e.lat === undefined || e.lat === null ? null : Number(e.lat.toFixed(6)),
    lng: e.lng === undefined || e.lng === null ? null : Number(e.lng.toFixed(6)),
  });
}
