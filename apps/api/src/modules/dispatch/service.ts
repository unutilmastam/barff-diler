import {
  DISPATCH_QUEUE_STATUSES,
  isDispatchLate,
  type DispatchAssignInput,
  type DispatchAssignResult,
  type DispatchBoard,
  type DispatchOrder,
  type DispatchTrip,
  type dispatchQuerySchema,
} from '@barff/shared';
import { and, asc, eq, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { z } from 'zod';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import type { AuthContext } from '../../plugins/auth';
import { transitionOrder } from '../orders/service';
import { warehouseCouriers } from '../warehouse/service';

/**
 * Admin dispetcher (B13; docs/02 §4.4, docs/06 `/admin/dispatch`): tayyor buyurtmalar (xarita
 * nuqtalari bilan), kuryerlar (holat, yuklama), reyslar; bir nechta buyurtmani bitta kuryerga
 * biriktirish. Har bir biriktirish — `transitionOrder` (order-machine, `order_events`).
 */

const courierU = alias(s.users, 'dp_courier');

const packsSql =
  sql`(SELECT COALESCE(SUM(${s.orderItems.qtyPacks}), 0) FROM ${s.orderItems} WHERE ${s.orderItems.orderId} = ${s.orders.id})`.mapWith(
    Number,
  );

function orderSelect(db: Db) {
  return db
    .select({
      order: s.orders,
      shopName: s.shops.name,
      courierId: courierU.publicId,
      tripId: s.deliveryTrips.publicId,
      packs: packsSql,
    })
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .leftJoin(courierU, eq(courierU.id, s.orders.courierId))
    .leftJoin(s.deliveryTrips, eq(s.deliveryTrips.id, s.orders.tripId));
}

type OrderRowOut = Awaited<ReturnType<ReturnType<typeof orderSelect>['where']>>[number];

function cardOf(r: OrderRowOut, now: Date): DispatchOrder {
  const o = r.order;
  return {
    id: o.publicId,
    number: o.number,
    status: o.status,
    shopName: r.shopName,
    addressText: o.addressSnapshot.addressText,
    lat: o.addressSnapshot.lat,
    lng: o.addressSnapshot.lng,
    deliveryDate: o.deliveryDate,
    deliverySlot: o.deliverySlot,
    paymentMethod: o.paymentMethod,
    total: o.total,
    totalPacks: r.packs,
    late: isDispatchLate(o, now),
    courierId: r.courierId ?? null,
    tripId: r.tripId ?? null,
    version: o.version,
  };
}

const urgentOrder = [
  asc(s.orders.deliveryDate),
  asc(s.orders.deliverySlot),
  asc(s.orders.readyAt),
  asc(s.orders.id),
];

export async function dispatchBoard(
  db: Db,
  q: z.output<typeof dispatchQuerySchema>,
  now = new Date(),
): Promise<DispatchBoard> {
  const [queueRows, tripRows, couriers] = await Promise.all([
    orderSelect(db)
      .where(
        and(
          isNull(s.orders.deletedAt),
          inArray(s.orders.status, [...DISPATCH_QUEUE_STATUSES]),
          lte(s.orders.deliveryDate, q.date),
        ),
      )
      .orderBy(...urgentOrder)
      .limit(500),
    db
      .select({
        trip: s.deliveryTrips,
        courierId: courierU.publicId,
      })
      .from(s.deliveryTrips)
      .innerJoin(courierU, eq(courierU.id, s.deliveryTrips.courierId))
      .where(and(ne(s.deliveryTrips.status, 'DONE'), lte(s.deliveryTrips.date, q.date)))
      .orderBy(asc(s.deliveryTrips.date), asc(s.deliveryTrips.id))
      .limit(200),
    warehouseCouriers(db, now),
  ]);
  const tripIds = tripRows.map((t) => t.trip.id);
  const tripOrders =
    tripIds.length > 0
      ? await orderSelect(db)
          .where(and(isNull(s.orders.deletedAt), inArray(s.orders.tripId, tripIds)))
          .orderBy(...urgentOrder)
      : [];
  const byTrip = new Map<number, DispatchOrder[]>();
  for (const r of tripOrders) {
    if (r.order.tripId === null) continue;
    const list = byTrip.get(r.order.tripId) ?? [];
    list.push(cardOf(r, now));
    byTrip.set(r.order.tripId, list);
  }
  const trips: DispatchTrip[] = [];
  for (const { trip, courierId } of tripRows) {
    const orders = byTrip.get(trip.id) ?? [];
    if (orders.length === 0) continue;
    const active = orders.filter((o) => ['ASSIGNED', 'ACCEPTED', 'ON_THE_WAY'].includes(o.status));
    trips.push({
      id: trip.publicId,
      courierId,
      date: trip.date,
      status: trip.status,
      startedAt: trip.startedAt?.toISOString() ?? null,
      orders,
      totalPacks: active.reduce((n, o) => n + o.totalPacks, 0),
      cashToCollect: active
        .filter((o) => o.paymentMethod === 'CASH')
        .reduce((n, o) => n + o.total, 0),
    });
  }
  return {
    queue: queueRows.map((r) => cardOf(r, now)),
    couriers,
    trips,
    serverTime: now.toISOString(),
  };
}

function failureOf(e: unknown): { code: string; message: string } {
  if (e instanceof AppError) return { code: e.code, message: e.message };
  throw e;
}

/**
 * Buyurtmalarni kuryerga biriktirish (reys). Har biri alohida tranzaksiyada o'tadi — biri
 * xato bersa (versiya eskirgan, holat o'zgargan), qolganlari baribir biriktiriladi.
 * `FAILED` (yetkazilmay qaytgan) — faqat qayta yuborilgandan keyin va faqat ombor: avval `READY`, keyin `ASSIGNED` (B101).
 */
export async function assignOrders(
  db: Db,
  auth: AuthContext,
  input: DispatchAssignInput,
): Promise<DispatchAssignResult> {
  const assigned: string[] = [];
  const failed: DispatchAssignResult['failed'] = [];
  for (const item of input.orders) {
    try {
      await assignOne(db, auth, item.id, input.courierId, item.version);
      assigned.push(item.id);
    } catch (e) {
      failed.push({ id: item.id, ...failureOf(e) });
    }
  }
  return { tripId: await tripOf(db, assigned[0]), assigned, failed };
}

/** Bitta buyurtma: xato bo'lsa (versiya, holat, kuryer) — `AppError` otiladi. */
export async function assignOne(
  db: Db,
  auth: AuthContext,
  orderId: string,
  courierId: string,
  version: number,
): Promise<void> {
  const [cur] = await db
    .select({ status: s.orders.status })
    .from(s.orders)
    .where(and(eq(s.orders.publicId, orderId), isNull(s.orders.deletedAt)))
    .limit(1);
  if (!cur) throw AppError.notFound('Buyurtma topilmadi');
  let v = version;
  if (cur.status === 'FAILED') {
    v = (await transitionOrder(db, auth, orderId, { to: 'READY', version: v })).version;
  }
  await transitionOrder(db, auth, orderId, { to: 'ASSIGNED', courierId, version: v });
}

export async function tripOf(db: Db, orderId: string | undefined): Promise<string | null> {
  if (!orderId) return null;
  const [row] = await db
    .select({ tripId: s.deliveryTrips.publicId })
    .from(s.orders)
    .innerJoin(s.deliveryTrips, eq(s.deliveryTrips.id, s.orders.tripId))
    .where(eq(s.orders.publicId, orderId))
    .limit(1);
  return row?.tripId ?? null;
}
