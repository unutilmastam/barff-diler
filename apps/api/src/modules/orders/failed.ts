/**
 * B100: yetkazilmagan buyurtmalar.
 * - Sabab (`order_events.meta.failReason` + kuryer izohi) — buyurtma kartasida va ro'yxatda.
 * - "Yetkazilmaganlar" ro'yxati: admin/menejer/ombor — hammasi, agent — o'z buyurtmalari.
 * - B101: qayta yuborish ikki qadam: admin/menejer/agent yangi kunni belgilaydi
 *   (`POST /orders/:id/reschedule` — holat o'zgarmaydi, `FAILED → FAILED` hodisasi
 *   `meta.rescheduledTo` bilan), so'ng OMBOR "Tayyor" bosadi (`FAILED → READY`). Belgilanmagan
 *   bo'lsa ombor bosa olmaydi (409). Bekor qilish (`→ CANCELLED`) — faqat admin.
 * - Bekor/rad qilinganda oldindan olingan to'lov storno qilinadi: bir tiyin ham "osilib" qolmaydi.
 */
import {
  FAIL_REASONS,
  formatMoney,
  parseIsoDay,
  tashkentDate,
  toIsoDay,
  type FailReason,
  type FailedOrder,
  type OrderFailure,
} from '@barff/shared';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { Db, DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { scopedOrders } from '../../lib/scope';
import type { AuthContext } from '../../plugins/auth';
import { applyToOrder, defaultCashAccountId, moveCash } from '../finance/common';

const PAYMENT_TYPES = ['PAYMENT_CASH', 'PAYMENT_TRANSFER', 'PAYMENT_ONLINE'] as const;
/** Qayta yuborish sanasi — bugundan boshlab 30 kun ichida. */
const RESCHEDULE_MAX_DAYS = 30;

function reasonOf(v: unknown): FailReason | null {
  return typeof v === 'string' && (FAIL_REASONS as readonly string[]).includes(v)
    ? (v as FailReason)
    : null;
}

interface FailEventLike {
  fromStatus?: string | null;
  toStatus: string;
  note: string | null;
  meta: Record<string, unknown> | null;
  createdAt: Date;
  actorName: string | null;
}

/** Qayta yuborish hodisasi: holat o'zgarmaydi (`FAILED → FAILED`), `meta.rescheduledTo`. */
function isReschedule(e: FailEventLike): boolean {
  return e.fromStatus === 'FAILED' && e.toStatus === 'FAILED';
}

/**
 * Oxirgi "Yetkazilmadi" hodisasidan sabab (tarix tartibida — oxirgisi) va undan keyin
 * belgilangan qayta yuborish kuni.
 */
export function failureOf(
  events: readonly FailEventLike[],
  canReschedule = false,
): OrderFailure | null {
  const idx = events.findLastIndex((e) => e.toStatus === 'FAILED' && !isReschedule(e));
  const ev = events[idx];
  if (!ev) return null;
  const re = events.slice(idx + 1).findLast(isReschedule);
  const to = re?.meta?.rescheduledTo;
  return {
    reason: reasonOf(ev.meta?.failReason),
    note: ev.note,
    courierName: ev.actorName,
    at: ev.createdAt.toISOString(),
    rescheduledTo: re && typeof to === 'string' ? to : null,
    rescheduledBy: re ? re.actorName : null,
    canReschedule,
  };
}

/** Admin, menejer va (o'z buyurtmasi — `scopedOrders`) agent qayta yuboradi. */
export function canRescheduleRole(role: AuthContext['role']): boolean {
  return role === 'ADMIN' || role === 'MANAGER' || role === 'AGENT';
}

/** Oxirgi hodisa "qayta yuborildi" bo'lsa — yangi kun (ombor "Tayyor" uchun shart). */
export async function rescheduledDayOf(tx: DbExecutor, orderId: number): Promise<string | null> {
  const [last] = await tx
    .select({
      fromStatus: s.orderEvents.fromStatus,
      toStatus: s.orderEvents.toStatus,
      meta: s.orderEvents.meta,
    })
    .from(s.orderEvents)
    .where(eq(s.orderEvents.orderId, orderId))
    .orderBy(desc(s.orderEvents.id))
    .limit(1);
  if (last?.fromStatus !== 'FAILED' || last.toStatus !== 'FAILED') return null;
  const to = last.meta?.rescheduledTo;
  return typeof to === 'string' ? to : null;
}

/** Qayta yuborish sanasi: bugun yoki keyingi 30 kun ichida (Toshkent). */
export function assertRescheduleDate(date: string, now: Date): void {
  const day = parseIsoDay(date);
  const today = toIsoDay(tashkentDate(now));
  const limit = toIsoDay(
    tashkentDate(new Date(now.getTime() + RESCHEDULE_MAX_DAYS * 24 * 60 * 60 * 1000)),
  );
  if (!day || date < today || date > limit) {
    throw AppError.badRequest('Qayta yuborish sanasi bugundan 30 kungacha bo‘lishi kerak');
  }
}

const courier = alias(s.users, 'fail_courier');
const agentUser = alias(s.users, 'fail_agent');

/** GET /orders/failed — "Yetkazilmaganlar" (eng yangisi birinchi). */
export async function listFailedOrders(db: Db, auth: AuthContext): Promise<FailedOrder[]> {
  const rows = await db
    .select({
      id: s.orders.id,
      publicId: s.orders.publicId,
      number: s.orders.number,
      invoiceNo: s.orders.invoiceNo,
      total: s.orders.total,
      deliveryDate: s.orders.deliveryDate,
      shopName: s.shops.name,
      shopPhone: s.shops.ownerPhone,
      agentName: agentUser.fullName,
    })
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .leftJoin(agentUser, eq(agentUser.id, s.orders.agentId))
    .where(scopedOrders(auth, eq(s.orders.status, 'FAILED'), isNull(s.orders.deletedAt)))
    .orderBy(desc(s.orders.updatedAt))
    .limit(200);
  if (rows.length === 0) return [];
  const events = await db
    .select({
      orderId: s.orderEvents.orderId,
      fromStatus: s.orderEvents.fromStatus,
      toStatus: s.orderEvents.toStatus,
      note: s.orderEvents.note,
      meta: s.orderEvents.meta,
      createdAt: s.orderEvents.createdAt,
      actorName: courier.fullName,
    })
    .from(s.orderEvents)
    .leftJoin(courier, eq(courier.id, s.orderEvents.actorId))
    .where(
      and(
        inArray(
          s.orderEvents.orderId,
          rows.map((r) => r.id),
        ),
        eq(s.orderEvents.toStatus, 'FAILED'),
      ),
    )
    .orderBy(s.orderEvents.createdAt, s.orderEvents.id);
  const byOrder = new Map<number, FailEventLike[]>();
  for (const e of events) {
    const list = byOrder.get(e.orderId) ?? [];
    list.push(e);
    byOrder.set(e.orderId, list);
  }
  return rows
    .map((r) => {
      const failure = failureOf(byOrder.get(r.id) ?? [], canRescheduleRole(auth.role));
      return {
        id: r.publicId,
        number: r.number,
        invoiceNo: r.invoiceNo,
        shopName: r.shopName,
        shopPhone: r.shopPhone,
        agentName: r.agentName,
        total: r.total,
        deliveryDate: r.deliveryDate,
        failure: failure ?? {
          reason: null,
          note: null,
          courierName: null,
          at: new Date(0).toISOString(),
          rescheduledTo: null,
          rescheduledBy: null,
          canReschedule: canRescheduleRole(auth.role),
        },
      };
    })
    .sort((a, b) => b.failure.at.localeCompare(a.failure.at));
}

/**
 * Bekor/rad qilingan buyurtmaga taqsimlangan to'lovlarni storno qiladi (tranzaksiya ichida):
 * teskari yozuv (`REVERSAL`), taqsimot −, buyurtma `paid_amount` −, magazin balansi −.
 * Pul qayerda bo'lsa — o'sha yerdan chiqadi:
 * - kassaga yozilgan to'lov → o'sha kassadan;
 * - xodim topshirgan naqd (handover) → asosiy kassadan;
 * - hali xodim qo'lida (agent topshirmagan) → kassa o'zgarmaydi, xodim qo'lidagi summa kamayadi
 *   (u pulni magazinga qaytaradi).
 * Natija: qaytarilgan jami summa (so'm).
 */
export async function refundOrderPayments(
  tx: DbExecutor,
  auth: AuthContext,
  order: { id: number; shopId: number; number: string },
): Promise<number> {
  const allocs = await tx
    .select({
      amount: s.paymentAllocations.amount,
      entry: s.ledgerEntries,
    })
    .from(s.paymentAllocations)
    .innerJoin(s.ledgerEntries, eq(s.ledgerEntries.id, s.paymentAllocations.ledgerEntryId))
    .where(
      and(
        eq(s.paymentAllocations.orderId, order.id),
        inArray(s.ledgerEntries.type, [...PAYMENT_TYPES]),
        isNull(s.ledgerEntries.reversedAt),
      ),
    )
    .for('update');
  let refunded = 0;
  for (const a of allocs) {
    if (a.amount <= 0) continue;
    const e = a.entry;
    const [res] = await tx.insert(s.ledgerEntries).values({
      shopId: e.shopId,
      orderId: order.id,
      type: 'REVERSAL',
      amount: -a.amount,
      note: `${order.number}: buyurtma bekor — to‘lov qaytarildi`,
      cashAccountId: e.cashAccountId,
      reversalOfId: e.id,
      createdBy: auth.userId,
    });
    const accountId =
      e.cashAccountId ?? (e.handoverId !== null ? await defaultCashAccountId(tx) : null);
    if (accountId !== null) {
      await moveCash(tx, {
        accountId,
        type: 'REVERSAL',
        amount: -a.amount,
        userId: auth.userId,
        ledgerEntryId: res.insertId,
        note: `${order.number}: bekor — ${formatMoney(a.amount)} qaytarildi`,
      });
    }
    await tx.insert(s.paymentAllocations).values({
      ledgerEntryId: res.insertId,
      orderId: order.id,
      amount: -a.amount,
    });
    await applyToOrder(tx, order.id, -a.amount);
    await tx
      .update(s.shops)
      .set({ balance: sql`${s.shops.balance} - ${a.amount}` })
      .where(eq(s.shops.id, e.shopId));
    // To'lov butunlay shu buyurtmaga tegishli bo'lsa — asl yozuv "storno qilingan".
    if (a.amount >= e.amount) {
      await tx
        .update(s.ledgerEntries)
        .set({ reversedAt: new Date() })
        .where(eq(s.ledgerEntries.id, e.id));
    }
    refunded += a.amount;
  }
  return refunded;
}
