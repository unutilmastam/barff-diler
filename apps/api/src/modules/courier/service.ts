import {
  allowedTransitions,
  cashToCollect,
  COURIER_ACTIVE_STATUSES,
  estimateWeightKg,
  isCourierLate,
  tashkentDate,
  toIsoDay,
  type CourierCash,
  type CourierHistory,
  type CourierStatusBody,
  type CourierTask,
  type CourierTaskDetail,
  type CourierTasks,
} from '@barff/shared';
import { and, asc, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { imageUrl } from '../../lib/files';
import type { AuthContext } from '../../plugins/auth';
import { logActivity } from '../activity/log';
import { requireAdminConfirmation } from '../orders/service';
import { courierConfig } from './step';

/**
 * Kuryer ilovasi (B14, docs/06 §4): faqat o'ziga biriktirilgan buyurtmalar (`courier_id`).
 * Holat o'zgarishi `POST /orders/:id/transition` orqali — bu yerda o'qish, kassa, holat, joy.
 */

const agentU = alias(s.users, 'cr_agent');

const lineStats = sql<string>`(SELECT CONCAT(COALESCE(SUM(${s.orderItems.qtyPacks}), 0), ':', COALESCE(SUM(${s.orderItems.qtyPacks} * ${s.orderItems.packSize}), 0), ':', COALESCE(SUM(${s.orderItems.qtyPacks} * ${s.orderItems.packSize} * JSON_EXTRACT(${s.orderItems.productSnapshot}, '$.volumeMl')), 0)) FROM ${s.orderItems} WHERE ${s.orderItems.orderId} = ${s.orders.id})`;

function taskSelect(db: Db) {
  return db
    .select({
      order: s.orders,
      shopName: s.shops.name,
      ownerFullName: s.shops.ownerFullName,
      ownerPhone: s.shops.ownerPhone,
      agentName: agentU.fullName,
      agentPhone: agentU.phone,
      stats: lineStats,
    })
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .leftJoin(agentU, eq(agentU.id, s.orders.agentId));
}

type TaskRow = Awaited<ReturnType<ReturnType<typeof taskSelect>['where']>>[number];

function taskOf(r: TaskRow, now: Date): CourierTask {
  const o = r.order;
  const [packs = 0, pieces = 0, volume = 0] = r.stats.split(':').map(Number);
  return {
    id: o.publicId,
    number: o.number,
    status: o.status,
    shopName: r.shopName,
    ownerFullName: r.ownerFullName,
    ownerPhone: o.addressSnapshot.contactPhone ?? r.ownerPhone,
    addressText: o.addressSnapshot.addressText,
    landmark: o.addressSnapshot.landmark,
    lat: o.addressSnapshot.lat,
    lng: o.addressSnapshot.lng,
    deliveryDate: o.deliveryDate,
    deliverySlot: o.deliverySlot,
    late: isCourierLate(o, now),
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    total: o.total,
    cashToCollect: cashToCollect(o),
    totalPacks: packs,
    totalPieces: pieces,
    // volume = ml × dona; estimateWeightKg litr bo'yicha hisoblaydi.
    weightKg: estimateWeightKg([{ volumeMl: volume, pieces: 1 }]),
    agentName: r.agentName ?? null,
    agentPhone: r.agentPhone ?? null,
    comment: o.comment,
    version: o.version,
  };
}

/** Toshkent kunining UTC chegaralari. */
function dayRange(date: string): [Date, Date] {
  const start = new Date(`${date}T00:00:00+05:00`);
  return [start, new Date(start.getTime() + 86_400_000)];
}

async function cashOnHand(db: Db, courierId: number): Promise<number> {
  const [row] = await db
    .select({ n: sql<string>`COALESCE(SUM(${s.orders.cashCollected}), 0)` })
    .from(s.orders)
    .leftJoin(s.deliveryTrips, eq(s.deliveryTrips.id, s.orders.tripId))
    .where(
      and(
        eq(s.orders.courierId, courierId),
        eq(s.orders.status, 'DELIVERED'),
        sql`COALESCE(${s.deliveryTrips.cashHandedOver}, FALSE) = FALSE`,
      ),
    );
  return Number(row?.n ?? 0);
}

export async function courierTasks(
  db: Db,
  auth: AuthContext,
  now = new Date(),
): Promise<CourierTasks> {
  const [rows, [me], config, onHand] = await Promise.all([
    taskSelect(db)
      .where(
        and(
          eq(s.orders.courierId, auth.userId),
          isNull(s.orders.deletedAt),
          inArray(s.orders.status, [...COURIER_ACTIVE_STATUSES]),
        ),
      )
      .orderBy(asc(s.orders.deliveryDate), asc(s.orders.deliverySlot), asc(s.orders.id))
      .limit(200),
    db
      .select({ status: s.users.courierStatus })
      .from(s.users)
      .where(eq(s.users.id, auth.userId))
      .limit(1),
    courierConfig(db),
    cashOnHand(db, auth.userId),
  ]);
  const items = rows.map((r) => taskOf(r, now));
  // Yo'ldagi birinchi, keyin qabul qilingan, keyin yangilar.
  const rank = { ON_THE_WAY: 0, ACCEPTED: 1, ASSIGNED: 2 } as Record<string, number>;
  items.sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3));
  return {
    items,
    courierStatus: me?.status ?? 'FREE',
    config,
    cashOnHand: onHand,
    serverTime: now.toISOString(),
  };
}

export async function courierTask(
  db: Db,
  auth: AuthContext,
  publicId: string,
  now = new Date(),
): Promise<CourierTaskDetail> {
  const [row] = await taskSelect(db)
    .where(
      and(
        eq(s.orders.publicId, publicId),
        eq(s.orders.courierId, auth.userId),
        isNull(s.orders.deletedAt),
      ),
    )
    .limit(1);
  if (!row) throw AppError.notFound('Buyurtma topilmadi');
  const [items, [failEv], adminGate, cfg] = await Promise.all([
    db
      .select({ item: s.orderItems, productId: s.products.publicId })
      .from(s.orderItems)
      .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
      .where(eq(s.orderItems.orderId, row.order.id))
      .orderBy(asc(s.orderItems.id)),
    row.order.status === 'FAILED'
      ? db
          .select({ meta: s.orderEvents.meta, note: s.orderEvents.note })
          .from(s.orderEvents)
          .where(and(eq(s.orderEvents.orderId, row.order.id), eq(s.orderEvents.toStatus, 'FAILED')))
          .orderBy(desc(s.orderEvents.id))
          .limit(1)
      : Promise.resolve([]),
    requireAdminConfirmation(db),
    courierConfig(db),
  ]);
  const reason = failEv?.meta?.failReason;
  return {
    ...taskOf(row, now),
    items: items.map(({ item, productId }) => ({
      productId,
      name: item.productSnapshot.nameUz,
      volumeMl: item.productSnapshot.volumeMl,
      imageUrl: imageUrl(item.productSnapshot.imageUrl),
      qtyPacks: item.qtyPacks,
      packSize: item.packSize,
      unitPrice: item.unitPrice,
    })),
    allowedTransitions: allowedTransitions(row.order.status, auth.role, {
      requireAdminConfirmation: adminGate,
      acceptIsDeparture: cfg.acceptIsDeparture,
    }),
    deliveredAt: row.order.deliveredAt?.toISOString() ?? null,
    cashCollected: row.order.cashCollected,
    failReason: typeof reason === 'string' ? reason : (failEv?.note ?? null),
  };
}

export async function courierCash(
  db: Db,
  auth: AuthContext,
  date: string | undefined,
  now = new Date(),
): Promise<CourierCash> {
  const day = date ?? toIsoDay(tashkentDate(now));
  const [from, to] = dayRange(day);
  const rows = await db
    .select({
      order: s.orders,
      shopName: s.shops.name,
      handedOver: s.deliveryTrips.cashHandedOver,
    })
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .leftJoin(s.deliveryTrips, eq(s.deliveryTrips.id, s.orders.tripId))
    .where(
      and(
        eq(s.orders.courierId, auth.userId),
        eq(s.orders.status, 'DELIVERED'),
        eq(s.orders.paymentMethod, 'CASH'),
        gte(s.orders.deliveredAt, from),
        lt(s.orders.deliveredAt, to),
      ),
    )
    .orderBy(asc(s.orders.deliveredAt));
  const orders = rows.map((r) => ({
    id: r.order.publicId,
    number: r.order.number,
    shopName: r.shopName,
    amount: r.order.cashCollected ?? 0,
    expected: r.order.total,
    deliveredAt: (r.order.deliveredAt ?? now).toISOString(),
    handedOver: r.handedOver ?? false,
  }));
  const total = orders.reduce((n, o) => n + o.amount, 0);
  const onHand = orders.filter((o) => !o.handedOver).reduce((n, o) => n + o.amount, 0);
  return {
    date: day,
    total,
    onHand,
    handedOver: orders.length > 0 && onHand === 0,
    orders,
  };
}

const HISTORY_PAGE = 30;

export async function courierHistory(
  db: Db,
  auth: AuthContext,
  page: number,
): Promise<CourierHistory> {
  const rows = await db
    .select({ order: s.orders, shopName: s.shops.name })
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .where(
      and(eq(s.orders.courierId, auth.userId), inArray(s.orders.status, ['DELIVERED', 'FAILED'])),
    )
    .orderBy(desc(s.orders.updatedAt), desc(s.orders.id))
    .limit(HISTORY_PAGE + 1)
    .offset((page - 1) * HISTORY_PAGE);
  const failedIds = rows.filter((r) => r.order.status === 'FAILED').map((r) => r.order.id);
  const reasons = new Map<number, string>();
  if (failedIds.length > 0) {
    const evs = await db
      .select({
        orderId: s.orderEvents.orderId,
        meta: s.orderEvents.meta,
        note: s.orderEvents.note,
      })
      .from(s.orderEvents)
      .where(and(inArray(s.orderEvents.orderId, failedIds), eq(s.orderEvents.toStatus, 'FAILED')))
      .orderBy(asc(s.orderEvents.id));
    for (const e of evs) {
      const r = e.meta?.failReason;
      reasons.set(e.orderId, typeof r === 'string' ? r : (e.note ?? ''));
    }
  }
  return {
    items: rows.slice(0, HISTORY_PAGE).map(({ order: o, shopName }) => ({
      id: o.publicId,
      number: o.number,
      status: o.status,
      shopName,
      addressText: o.addressSnapshot.addressText,
      total: o.total,
      cashCollected: o.cashCollected,
      paymentMethod: o.paymentMethod,
      at: (o.deliveredAt ?? o.updatedAt).toISOString(),
      failReason: reasons.get(o.id) ?? null,
    })),
    page,
    hasMore: rows.length > HISTORY_PAGE,
  };
}

/** "Ishdaman" / "Dam olyapman". Faol buyurtma bo'lsa OFF ga o'tib bo'lmaydi. */
export async function setCourierStatus(
  db: Db,
  auth: AuthContext,
  body: CourierStatusBody,
): Promise<{ status: 'FREE' | 'BUSY' | 'OFF' }> {
  const [row] = await db
    .select({ n: sql<string>`COUNT(*)` })
    .from(s.orders)
    .where(
      and(
        eq(s.orders.courierId, auth.userId),
        inArray(s.orders.status, ['ACCEPTED', 'ON_THE_WAY']),
      ),
    );
  const busy = Number(row?.n ?? 0) > 0;
  if (body.status === 'OFF' && busy) {
    throw AppError.conflict('Avval qo‘ldagi buyurtmalarni yakunlang');
  }
  const status = body.status === 'FREE' && busy ? 'BUSY' : body.status;
  await db.update(s.users).set({ courierStatus: status }).where(eq(s.users.id, auth.userId));
  return { status };
}

/** Joylashuv (docs/11 §3): faqat oxirgi nuqta saqlanadi; tez-tez yuborilsa e'tiborsiz. */
export const LOCATION_MIN_INTERVAL_MS = 20_000;

export async function saveCourierLocation(
  db: Db,
  auth: AuthContext,
  geo: { lat: number; lng: number; accuracyM?: number | undefined },
  now = new Date(),
): Promise<{ saved: boolean }> {
  const [prev] = await db
    .select({ recordedAt: s.courierLive.recordedAt, source: s.courierLive.source })
    .from(s.courierLive)
    .where(eq(s.courierLive.courierId, auth.userId))
    .limit(1);
  if (prev && now.getTime() - prev.recordedAt.getTime() < LOCATION_MIN_INTERVAL_MS) {
    return { saved: false };
  }
  // Mashina GPS qurilmasi (B15) yaqinda yozgan bo'lsa — telefon nuqtasi uni bosmaydi.
  if (prev?.source === 'DEVICE' && now.getTime() - prev.recordedAt.getTime() < 120_000) {
    return { saved: false };
  }
  const values = {
    lat: Number(geo.lat.toFixed(6)),
    lng: Number(geo.lng.toFixed(6)),
    accuracyM: geo.accuracyM === undefined ? null : Math.round(geo.accuracyM),
    source: 'PHONE' as const,
    recordedAt: now,
  };
  await db
    .insert(s.courierLive)
    .values({ courierId: auth.userId, ...values })
    .onDuplicateKeyUpdate({ set: values });
  return { saved: true };
}

/** Admin: reys naqdi kuryerdan qabul qilindi. */
export async function handoverTrip(
  db: Db,
  auth: AuthContext,
  tripPublicId: string,
  now = new Date(),
): Promise<{ id: string; cashTotal: number; handedOverAt: string }> {
  return db.transaction(async (tx) => {
    const [trip] = await tx
      .select()
      .from(s.deliveryTrips)
      .where(eq(s.deliveryTrips.publicId, tripPublicId))
      .for('update');
    if (!trip) throw AppError.notFound('Reys topilmadi');
    if (trip.cashHandedOver) throw AppError.conflict('Naqd allaqachon qabul qilingan');
    const [sum] = await tx
      .select({ n: sql<string>`COALESCE(SUM(${s.orders.cashCollected}), 0)` })
      .from(s.orders)
      .where(and(eq(s.orders.tripId, trip.id), eq(s.orders.status, 'DELIVERED')));
    const cashTotal = Number(sum?.n ?? 0);
    await tx
      .update(s.deliveryTrips)
      .set({ cashHandedOver: true, handedOverAt: now, cashTotal })
      .where(eq(s.deliveryTrips.id, trip.id));
    await logActivity(tx, auth, {
      action: 'PAYMENT_RECEIVED',
      entity: 'trip',
      entityId: trip.publicId,
      summary: 'Reys naqdi kuryerdan qabul qilindi',
      amount: cashTotal,
    });
    return { id: trip.publicId, cashTotal, handedOverAt: now.toISOString() };
  });
}
