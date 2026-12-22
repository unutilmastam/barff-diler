import {
  APPROACH_M,
  ARRIVE_M,
  bearing,
  detectStops,
  distanceMeters,
  ErrorCode,
  FRESH_MS,
  inServiceArea,
  isPlausibleMove,
  LONG_STOP_MS,
  liveTone,
  OVERSPEED_KMH_DEFAULT,
  POSITIONS_KEEP_DAYS,
  roughEtaSec,
  SIGNAL_LOST_MS,
  simplifyTrack,
  stageOf,
  STOP_RADIUS_M,
  trackStats,
  type LiveCourier,
  type OrderTracking,
  type PhoneLocation,
  type TrackingLive,
  type TrackingReport,
  type TrackPoint,
  type Trail,
} from '@barff/shared';
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, ne } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import type { AuthContext } from '../../plugins/auth';
import { readSettings } from '../orders/service';

/**
 * Jonli kuzatuv (B15, docs/11). Joylashuv faqat kuryer telefonidan (SAVOLLAR #96):
 * «Ishdaman» yoqilgan va ilova ochiq bo'lsa ~10 s / 30 m da bir nuqta keladi.
 */

const HOUR_MS = 3_600_000;
const TASHKENT_OFFSET_MS = 5 * HOUR_MS;
/** Bir xil nuqtalar oqimini kamaytirish: shundan tez kelganlari saqlanmaydi. */
export const MIN_POINT_GAP_MS = 4_000;
/** Bir turdagi ogohlantirish qayta yozilmaydigan oraliq. */
const ALERT_COOLDOWN_MS = 10 * 60_000;
/** Mijoz `t` maydoni server vaqtidan shuncha farq qilsa — server vaqti olinadi. */
const CLOCK_SKEW_MS = 5 * 60_000;

const ACTIVE = ['ASSIGNED', 'ACCEPTED', 'ON_THE_WAY'] as const;
const ADMIN_ROLES = new Set(['ADMIN', 'MANAGER', 'OWNER']);

/** `YYYY-MM-DD` (Toshkent) → UTC [boshi, oxiri). */
export function tashkentDayRange(date: string): { start: Date; end: Date } {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const start = new Date(Date.UTC(y, m - 1, d) - TASHKENT_OFFSET_MS);
  return { start, end: new Date(start.getTime() + 24 * HOUR_MS) };
}

function tashkentToday(now: Date): string {
  return new Date(now.getTime() + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);
}

export async function overspeedLimit(db: Db): Promise<number> {
  const m = await readSettings(db, ['tracking_overspeed_kmh']);
  const v = m.get('tracking_overspeed_kmh');
  return typeof v === 'number' && v >= 30 && v <= 200 ? Math.round(v) : OVERSPEED_KMH_DEFAULT;
}

async function keepDays(db: Db): Promise<number> {
  const m = await readSettings(db, ['positions_keep_days']);
  const v = m.get('positions_keep_days');
  return typeof v === 'number' && v >= 7 && v <= 365 ? Math.round(v) : POSITIONS_KEEP_DAYS;
}

/* ------------------------------------------------------------------ telefon nuqtasi */

export type IngestResult =
  { saved: true } | { saved: false; reason: 'TOO_SOON' | 'OUT_OF_AREA' | 'JUMP' | 'OLD' };

/**
 * `POST /courier/location`. «Dam» (OFF) holatida nuqta qabul qilinmaydi (409) — kuzatuv faqat
 * ish vaqtida (docs/11 §9). Xizmat hududidan tashqari va aql bovar qilmaydigan sakrash — tashlanadi.
 */
export async function ingestPhone(
  db: Db,
  auth: AuthContext,
  body: PhoneLocation,
  now = new Date(),
): Promise<IngestResult> {
  const [me] = await db
    .select({ status: s.users.courierStatus })
    .from(s.users)
    .where(eq(s.users.id, auth.userId))
    .limit(1);
  if (!me || me.status === 'OFF' || me.status === null) {
    throw new AppError(409, ErrorCode.COURIER_OFF_DUTY, '«Dam» rejimida joylashuv yuborilmaydi');
  }
  const at =
    body.t !== undefined && Math.abs(body.t - now.getTime()) <= CLOCK_SKEW_MS
      ? new Date(body.t)
      : now;
  const point = { lat: Number(body.lat.toFixed(6)), lng: Number(body.lng.toFixed(6)) };
  if (!inServiceArea(point)) return { saved: false, reason: 'OUT_OF_AREA' };

  const [prev] = await db
    .select()
    .from(s.courierLive)
    .where(eq(s.courierLive.courierId, auth.userId))
    .limit(1);
  const prevFix = prev ? { lat: prev.lat, lng: prev.lng, at: prev.recordedAt.getTime() } : null;
  if (prevFix && at.getTime() <= prevFix.at) return { saved: false, reason: 'OLD' };
  if (prevFix && at.getTime() - prevFix.at < MIN_POINT_GAP_MS) {
    return { saved: false, reason: 'TOO_SOON' };
  }
  if (!isPlausibleMove(prevFix, { ...point, at: at.getTime() })) {
    return { saved: false, reason: 'JUMP' };
  }

  const moved = prevFix ? distanceMeters(prevFix, point) : 0;
  const dtSec = prevFix ? (at.getTime() - prevFix.at) / 1000 : 0;
  const derivedKmh =
    prevFix && dtSec > 0 && dtSec * 1000 <= 2 * 60_000 ? (moved / dtSec) * 3.6 : null;
  const speedKmh =
    body.speedKmh !== undefined
      ? Math.round(body.speedKmh)
      : derivedKmh === null
        ? null
        : Math.round(derivedKmh);
  const course =
    body.course !== undefined
      ? Math.round(body.course) % 360
      : prevFix && moved >= 10
        ? bearing(prevFix, point)
        : (prev?.course ?? null);
  const fresh = prevFix !== null && at.getTime() - prevFix.at <= SIGNAL_LOST_MS;
  const still = fresh && moved <= STOP_RADIUS_M && (speedKmh ?? 0) < 5;
  const stoppedSince = still ? (prev?.stoppedSince ?? prev?.recordedAt ?? at) : null;

  const live = {
    lat: point.lat,
    lng: point.lng,
    accuracyM: body.accuracyM === undefined ? null : Math.round(body.accuracyM),
    source: 'PHONE' as const,
    recordedAt: at,
    speedKmh,
    course,
    stoppedSince,
  };
  await db.transaction(async (tx) => {
    await tx.insert(s.positions).values({
      courierId: auth.userId,
      source: 'PHONE',
      recordedAt: at,
      lat: point.lat,
      lng: point.lng,
      speedKmh,
      course,
      accuracyM: live.accuracyM,
      receivedAt: now,
    });
    await tx
      .insert(s.courierLive)
      .values({ courierId: auth.userId, ...live })
      .onDuplicateKeyUpdate({ set: live });
    // Signal qaytdi — ochiq "signal yo'q" yopiladi.
    await tx
      .update(s.trackingAlerts)
      .set({ resolvedAt: now })
      .where(
        and(
          eq(s.trackingAlerts.courierId, auth.userId),
          eq(s.trackingAlerts.type, 'SIGNAL_LOST'),
          isNull(s.trackingAlerts.resolvedAt),
        ),
      );
  });

  await Promise.all([
    geofence(db, auth.userId, point, now),
    speedAndStopAlerts(db, auth.userId, { speedKmh, stoppedSince, at }, now),
  ]);
  return { saved: true };
}

async function recentAlert(
  db: Db,
  courierId: number,
  type: (typeof s.TRACKING_ALERT_TYPES)[number],
  since: Date,
): Promise<boolean> {
  const [row] = await db
    .select({ id: s.trackingAlerts.id })
    .from(s.trackingAlerts)
    .where(
      and(
        eq(s.trackingAlerts.courierId, courierId),
        eq(s.trackingAlerts.type, type),
        gte(s.trackingAlerts.createdAt, since),
      ),
    )
    .limit(1);
  return row !== undefined;
}

async function speedAndStopAlerts(
  db: Db,
  courierId: number,
  p: { speedKmh: number | null; stoppedSince: Date | null; at: Date },
  now: Date,
): Promise<void> {
  if (p.speedKmh !== null) {
    const limit = await overspeedLimit(db);
    if (
      p.speedKmh > limit &&
      !(await recentAlert(db, courierId, 'OVERSPEED', new Date(now.getTime() - ALERT_COOLDOWN_MS)))
    ) {
      await db.insert(s.trackingAlerts).values({
        courierId,
        type: 'OVERSPEED',
        meta: { speedKmh: p.speedKmh, limitKmh: limit },
      });
    }
  }
  if (p.stoppedSince && p.at.getTime() - p.stoppedSince.getTime() >= LONG_STOP_MS) {
    // Faqat yo'lda (buyurtma bilan) turib qolsa; shu to'xtash uchun bir marta.
    const [onWay] = await db
      .select({ id: s.orders.id })
      .from(s.orders)
      .where(and(eq(s.orders.courierId, courierId), eq(s.orders.status, 'ON_THE_WAY')))
      .limit(1);
    if (onWay && !(await recentAlert(db, courierId, 'LONG_STOP', p.stoppedSince))) {
      await db.insert(s.trackingAlerts).values({
        courierId,
        type: 'LONG_STOP',
        orderId: onWay.id,
        meta: { since: p.stoppedSince.toISOString() },
      });
    }
  }
}

/**
 * Geofence (docs/11 §8): yo'ldagi har bir buyurtma manziligacha ≤ 1 km — "Yaqinlashmoqda",
 * ≤ 150 m — "Yetib keldi". Har bosqich `order_tracking` da bir marta; agentga bildirishnoma.
 */
async function geofence(
  db: Db,
  courierId: number,
  point: { lat: number; lng: number },
  now: Date,
): Promise<void> {
  const rows = await db
    .select({
      id: s.orders.id,
      number: s.orders.number,
      agentId: s.orders.agentId,
      dest: s.orders.addressSnapshot,
      approachAt: s.orderTracking.approachAt,
      arrivedAt: s.orderTracking.arrivedAt,
    })
    .from(s.orders)
    .leftJoin(s.orderTracking, eq(s.orderTracking.orderId, s.orders.id))
    .where(
      and(
        eq(s.orders.courierId, courierId),
        eq(s.orders.status, 'ON_THE_WAY'),
        isNull(s.orders.deletedAt),
      ),
    );
  for (const r of rows) {
    const d = distanceMeters(point, r.dest);
    const approach = d <= APPROACH_M && !r.approachAt;
    const arrive = d <= ARRIVE_M && !r.arrivedAt;
    if (!approach && !arrive) continue;
    const set = {
      approachAt: r.approachAt ?? now,
      arrivedAt: arrive ? now : (r.arrivedAt ?? null),
    };
    await db
      .insert(s.orderTracking)
      .values({ orderId: r.id, ...set })
      .onDuplicateKeyUpdate({ set });
    if (arrive) {
      await db.insert(s.trackingAlerts).values({
        courierId,
        type: 'GEOFENCE_ARRIVED',
        orderId: r.id,
        meta: { distanceM: Math.round(d) },
        resolvedAt: now,
      });
    }
    if (r.agentId !== null) {
      await db.insert(s.notifications).values({
        userId: r.agentId,
        orderId: r.id,
        type: arrive ? 'COURIER_ARRIVED' : 'COURIER_APPROACHING',
        title: arrive
          ? `${r.number}: kuryer yetib keldi`
          : `${r.number}: kuryer yaqinlashmoqda (≤ 1 km)`,
      });
    }
  }
}

/* ------------------------------------------------------------------ fon ishi */

/**
 * Har daqiqa: yo'ldagi kuryer 5 daqiqadan ko'p signal bermasa — SIGNAL_LOST (bir marta).
 * Kuniga bir (tick ichida): `positions_keep_days` dan eski nuqtalar o'chiriladi.
 */
export async function trackingTick(db: Db, now = new Date()): Promise<{ lost: number }> {
  const cutoff = new Date(now.getTime() - SIGNAL_LOST_MS);
  const rows = await db
    .selectDistinct({ courierId: s.orders.courierId, recordedAt: s.courierLive.recordedAt })
    .from(s.orders)
    .leftJoin(s.courierLive, eq(s.courierLive.courierId, s.orders.courierId))
    .where(and(eq(s.orders.status, 'ON_THE_WAY'), isNull(s.orders.deletedAt)));
  let lost = 0;
  for (const r of rows) {
    if (r.courierId === null) continue;
    if (r.recordedAt && r.recordedAt >= cutoff) continue;
    const [open] = await db
      .select({ id: s.trackingAlerts.id })
      .from(s.trackingAlerts)
      .where(
        and(
          eq(s.trackingAlerts.courierId, r.courierId),
          eq(s.trackingAlerts.type, 'SIGNAL_LOST'),
          isNull(s.trackingAlerts.resolvedAt),
        ),
      )
      .limit(1);
    if (open) continue;
    await db.insert(s.trackingAlerts).values({
      courierId: r.courierId,
      type: 'SIGNAL_LOST',
      meta: { lastAt: r.recordedAt?.toISOString() ?? null },
    });
    lost++;
  }
  return { lost };
}

export async function prunePositions(db: Db, now = new Date()): Promise<number> {
  const days = await keepDays(db);
  const before = new Date(now.getTime() - days * 24 * HOUR_MS);
  const [res] = await db.delete(s.positions).where(lt(s.positions.recordedAt, before));
  await db.delete(s.trackingAlerts).where(lt(s.trackingAlerts.createdAt, before));
  return res.affectedRows;
}

/* ------------------------------------------------------------------ admin: jonli */

export async function trackingLive(db: Db, now = new Date()): Promise<TrackingLive> {
  const { start: todayStart } = tashkentDayRange(tashkentToday(now));
  const [couriers, orders, delivered, alerts, limit] = await Promise.all([
    db
      .select({
        uid: s.users.id,
        id: s.users.publicId,
        name: s.users.fullName,
        phone: s.users.phone,
        vehicle: s.users.vehicle,
        status: s.users.courierStatus,
        live: s.courierLive,
      })
      .from(s.users)
      .leftJoin(s.courierLive, eq(s.courierLive.courierId, s.users.id))
      .where(and(eq(s.users.role, 'COURIER'), eq(s.users.isActive, true)))
      .orderBy(asc(s.users.fullName)),
    db
      .select({
        courierId: s.orders.courierId,
        id: s.orders.publicId,
        number: s.orders.number,
        status: s.orders.status,
        shopName: s.shops.name,
        dest: s.orders.addressSnapshot,
        paymentMethod: s.orders.paymentMethod,
        total: s.orders.total,
        paidAmount: s.orders.paidAmount,
      })
      .from(s.orders)
      .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
      .where(and(inArray(s.orders.status, [...ACTIVE]), isNull(s.orders.deletedAt)))
      .orderBy(asc(s.orders.deliveryDate), asc(s.orders.deliverySlot), asc(s.orders.id)),
    db
      .select({ courierId: s.orders.courierId, n: count() })
      .from(s.orders)
      .where(and(eq(s.orders.status, 'DELIVERED'), gte(s.orders.deliveredAt, todayStart)))
      .groupBy(s.orders.courierId),
    db
      .select({
        id: s.trackingAlerts.id,
        courierId: s.users.publicId,
        courierName: s.users.fullName,
        type: s.trackingAlerts.type,
        orderNumber: s.orders.number,
        createdAt: s.trackingAlerts.createdAt,
      })
      .from(s.trackingAlerts)
      .innerJoin(s.users, eq(s.users.id, s.trackingAlerts.courierId))
      .leftJoin(s.orders, eq(s.orders.id, s.trackingAlerts.orderId))
      .where(gte(s.trackingAlerts.createdAt, todayStart))
      .orderBy(desc(s.trackingAlerts.createdAt))
      .limit(30),
    overspeedLimit(db),
  ]);
  const deliveredBy = new Map(delivered.map((r) => [r.courierId, r.n]));
  const rank = { ON_THE_WAY: 0, ACCEPTED: 1, ASSIGNED: 2 } as Record<string, number>;
  const t = now.getTime();
  const items: LiveCourier[] = couriers.map((c) => {
    const mine = orders
      .filter((o) => o.courierId === c.uid)
      .sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3));
    const live = c.live;
    const delivering = mine.some((o) => o.status === 'ON_THE_WAY');
    const position = live
      ? {
          lat: live.lat,
          lng: live.lng,
          speedKmh: live.speedKmh,
          course: live.course,
          accuracyM: live.accuracyM,
          source: live.source,
          recordedAt: live.recordedAt.toISOString(),
          stale: t - live.recordedAt.getTime() > FRESH_MS,
          stoppedSince: live.stoppedSince?.toISOString() ?? null,
        }
      : null;
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      vehicle: c.vehicle,
      status: c.status ?? 'OFF',
      position,
      tone: live
        ? liveTone(
            {
              at: live.recordedAt.getTime(),
              speedKmh: live.speedKmh,
              stoppedSince: live.stoppedSince?.getTime() ?? null,
              delivering,
            },
            t,
            limit,
          )
        : null,
      orders: mine.map((o) => ({
        id: o.id,
        number: o.number,
        status: o.status,
        shopName: o.shopName,
        lat: o.dest.lat,
        lng: o.dest.lng,
        distanceM: live ? Math.round(distanceMeters(live, o.dest)) : null,
      })),
      cashToCollect: mine
        .filter((o) => o.paymentMethod === 'CASH')
        .reduce((n, o) => n + Math.max(0, o.total - o.paidAmount), 0),
      deliveredToday: deliveredBy.get(c.uid) ?? 0,
    };
  });
  return {
    items,
    alerts: alerts.map((a) => ({
      id: a.id,
      courierId: a.courierId,
      courierName: a.courierName,
      type: a.type,
      orderNumber: a.orderNumber ?? null,
      createdAt: a.createdAt.toISOString(),
    })),
    overspeedKmh: limit,
    serverTime: now.toISOString(),
  };
}

async function courierByPublicId(db: Db, publicId: string): Promise<number> {
  const [c] = await db
    .select({ id: s.users.id })
    .from(s.users)
    .where(and(eq(s.users.publicId, publicId), eq(s.users.role, 'COURIER')))
    .limit(1);
  if (!c) throw AppError.notFound('Kuryer topilmadi');
  return c.id;
}

export async function pointsBetween(
  db: Db,
  courierId: number,
  start: Date,
  end: Date,
): Promise<TrackPoint[]> {
  const rows = await db
    .select({
      lat: s.positions.lat,
      lng: s.positions.lng,
      at: s.positions.recordedAt,
      speedKmh: s.positions.speedKmh,
    })
    .from(s.positions)
    .where(
      and(
        eq(s.positions.courierId, courierId),
        gte(s.positions.recordedAt, start),
        lt(s.positions.recordedAt, end),
      ),
    )
    .orderBy(asc(s.positions.recordedAt))
    .limit(20_000);
  return rows.map((r) => ({ lat: r.lat, lng: r.lng, at: r.at.getTime(), speedKmh: r.speedKmh }));
}

/** Kunlik iz (tarix pleyeri): soddalashtirilgan nuqtalar, to'xtashlar, yetkazishlar. */
export async function courierTrail(db: Db, courierPublicId: string, date: string): Promise<Trail> {
  const courierId = await courierByPublicId(db, courierPublicId);
  const { start, end } = tashkentDayRange(date);
  const [points, events] = await Promise.all([
    pointsBetween(db, courierId, start, end),
    db
      .select({
        number: s.orders.number,
        shopName: s.shops.name,
        status: s.orderEvents.toStatus,
        lat: s.orderEvents.lat,
        lng: s.orderEvents.lng,
        at: s.orderEvents.createdAt,
      })
      .from(s.orderEvents)
      .innerJoin(s.orders, eq(s.orders.id, s.orderEvents.orderId))
      .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
      .where(
        and(
          eq(s.orderEvents.actorId, courierId),
          inArray(s.orderEvents.toStatus, ['DELIVERED', 'FAILED']),
          gte(s.orderEvents.createdAt, start),
          lt(s.orderEvents.createdAt, end),
        ),
      )
      .orderBy(asc(s.orderEvents.createdAt)),
  ]);
  const stats = trackStats(points);
  const iso = (ms: number) => new Date(ms).toISOString();
  return {
    courierId: courierPublicId,
    date,
    points: simplifyTrack(points, 8).map((p) => [p.lat, p.lng, p.at, p.speedKmh ?? null]),
    stops: detectStops(points).map((st) => ({
      lat: st.lat,
      lng: st.lng,
      from: iso(st.from),
      to: iso(st.to),
      durationSec: st.durationSec,
    })),
    deliveries: events.map((e) => ({
      number: e.number,
      shopName: e.shopName,
      status: e.status,
      lat: e.lat,
      lng: e.lng,
      at: e.at.toISOString(),
    })),
    ...stats,
  };
}

/** Hisobot (davr bo'yicha): har kuryer — masofa, harakat/to'xtash vaqti, yetkazishlar. */
export async function trackingReport(
  db: Db,
  q: { from: string; to: string },
): Promise<TrackingReport> {
  const { start } = tashkentDayRange(q.from);
  const { end } = tashkentDayRange(q.to);
  if (end.getTime() - start.getTime() > 32 * 24 * HOUR_MS) {
    throw AppError.badRequest('Davr 31 kundan oshmasin');
  }
  const [couriers, outcomes] = await Promise.all([
    db
      .select({ uid: s.users.id, id: s.users.publicId, name: s.users.fullName })
      .from(s.users)
      .where(eq(s.users.role, 'COURIER'))
      .orderBy(asc(s.users.fullName)),
    db
      .select({
        actorId: s.orderEvents.actorId,
        status: s.orderEvents.toStatus,
        n: count(),
      })
      .from(s.orderEvents)
      .where(
        and(
          inArray(s.orderEvents.toStatus, ['DELIVERED', 'FAILED']),
          // B101: "qayta yuborildi" (FAILED → FAILED) yetkazish urinishi emas.
          ne(s.orderEvents.fromStatus, 'FAILED'),
          gte(s.orderEvents.createdAt, start),
          lt(s.orderEvents.createdAt, end),
        ),
      )
      .groupBy(s.orderEvents.actorId, s.orderEvents.toStatus),
  ]);
  const outcome = (uid: number, st: string) =>
    outcomes.find((o) => o.actorId === uid && o.status === st)?.n ?? 0;
  const items: TrackingReport['items'] = [];
  for (const c of couriers) {
    const points = await pointsBetween(db, c.uid, start, end);
    const delivered = outcome(c.uid, 'DELIVERED');
    const failed = outcome(c.uid, 'FAILED');
    if (points.length === 0 && delivered === 0 && failed === 0) continue;
    // Kunlarga bo'lib hisoblanadi — tungi uzilish masofaga qo'shilmaydi.
    const byDay = new Map<string, TrackPoint[]>();
    for (const p of points) {
      const day = tashkentToday(new Date(p.at));
      const list = byDay.get(day) ?? [];
      list.push(p);
      byDay.set(day, list);
    }
    let distanceKm = 0;
    let movingSec = 0;
    let stoppedSec = 0;
    for (const list of byDay.values()) {
      const st = trackStats(list);
      distanceKm += st.distanceKm;
      movingSec += st.movingSec;
      stoppedSec += st.stoppedSec;
    }
    items.push({
      courierId: c.id,
      name: c.name,
      days: byDay.size,
      distanceKm: Math.round(distanceKm * 10) / 10,
      movingSec,
      stoppedSec,
      delivered,
      failed,
    });
  }
  return { from: q.from, to: q.to, items };
}

/* ------------------------------------------------------------------ buyurtma kuzatuvi */

async function trackingOf(
  db: Db,
  where: ReturnType<typeof eq>,
  now: Date,
  canSee: (o: { agentId: number | null }) => boolean,
): Promise<OrderTracking> {
  const [row] = await db
    .select({
      id: s.orders.id,
      agentId: s.orders.agentId,
      status: s.orders.status,
      courierId: s.orders.courierId,
      dest: s.orders.addressSnapshot,
      courierName: s.users.fullName,
      courierPhone: s.users.phone,
      vehicle: s.users.vehicle,
      live: s.courierLive,
      arrivedAt: s.orderTracking.arrivedAt,
    })
    .from(s.orders)
    .leftJoin(s.users, eq(s.users.id, s.orders.courierId))
    .leftJoin(s.courierLive, eq(s.courierLive.courierId, s.orders.courierId))
    .leftJoin(s.orderTracking, eq(s.orderTracking.orderId, s.orders.id))
    .where(and(where, isNull(s.orders.deletedAt)))
    .limit(1);
  // Faqat yo'lda bo'lganda; boshqa holatda (yoki begona buyurtma) — 404, mavjudligi ham oshkor emas.
  if (!row || !canSee(row) || row.status !== 'ON_THE_WAY' || row.courierId === null) {
    throw AppError.notFound('Kuzatuv mavjud emas');
  }
  const live = row.live;
  const dest = { lat: row.dest.lat, lng: row.dest.lng };
  const distanceM = live ? Math.round(distanceMeters(live, dest)) : null;
  let before = 0;
  if (live && distanceM !== null) {
    const others = await db
      .select({ dest: s.orders.addressSnapshot })
      .from(s.orders)
      .where(
        and(
          eq(s.orders.courierId, row.courierId),
          eq(s.orders.status, 'ON_THE_WAY'),
          ne(s.orders.id, row.id),
          isNull(s.orders.deletedAt),
        ),
      );
    before = others.filter((o) => distanceMeters(live, o.dest) < distanceM).length;
  }
  const stage = row.arrivedAt ? 'ARRIVED' : distanceM === null ? 'ON_THE_WAY' : stageOf(distanceM);
  return {
    stage,
    courier: live
      ? {
          lat: live.lat,
          lng: live.lng,
          course: live.course,
          updatedAt: live.recordedAt.toISOString(),
          stale: now.getTime() - live.recordedAt.getTime() > FRESH_MS,
        }
      : null,
    destination: dest,
    distanceM,
    etaSec: distanceM === null ? null : stage === 'ARRIVED' ? 0 : roughEtaSec(distanceM),
    before,
    courierName: row.courierName ?? '',
    courierPhone: row.courierPhone ?? null,
    vehicle: row.vehicle ?? null,
    arrivedAt: row.arrivedAt?.toISOString() ?? null,
  };
}

/** `GET /orders/:id/tracking`: buyurtma egasi (AGENT), ombor yoki admin; faqat ON_THE_WAY. */
export function orderTracking(
  db: Db,
  auth: AuthContext,
  orderPublicId: string,
  now = new Date(),
): Promise<OrderTracking> {
  return trackingOf(db, eq(s.orders.publicId, orderPublicId), now, (o) =>
    // B51: omborchi — yuborilgan buyurtma kuryeri qayerda.
    ADMIN_ROLES.has(auth.role) || auth.role === 'WAREHOUSE'
      ? true
      : auth.role === 'AGENT' && o.agentId === auth.userId,
  );
}

/** `GET /public/receipts/:code/tracking`: chek havolasi egasi — faqat shu buyurtma. */
export async function publicTracking(
  db: Db,
  code: string,
  now = new Date(),
): Promise<OrderTracking> {
  const [r] = await db
    .select({ orderId: s.receipts.orderId })
    .from(s.receipts)
    .where(eq(s.receipts.code, code))
    .limit(1);
  if (!r) throw AppError.notFound('Kuzatuv mavjud emas');
  return trackingOf(db, eq(s.orders.id, r.orderId), now, () => true);
}

/** Kuryer o'z kuzatuvini tekshirish uchun: rozilik bormi. */
export async function hasConsent(db: Db, userId: number): Promise<boolean> {
  const [u] = await db
    .select({ at: s.users.trackingConsentAt })
    .from(s.users)
    .where(eq(s.users.id, userId))
    .limit(1);
  return Boolean(u?.at);
}
