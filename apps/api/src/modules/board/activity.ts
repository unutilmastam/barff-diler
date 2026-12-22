/**
 * Faoliyat hisoboti — "bugun kim nima qildi" (B18, docs/15 §A). Manba: `order_events`
 * (holat o'tishlari: kim va qachon), `activity_log` (buyurtma/magazin yaratish, to'lov, tahrir),
 * `orders`, `delivery_trips` (naqd topshirish), `positions` (km).
 *
 * Hisob so'rov vaqtida jonli quriladi: indekslar `(user_id, created_at)`, `(created_at)`.
 * `daily_user_stats` keshi kerak bo'lsa keyin qo'shiladi (docs/SAVOLLAR.md #111).
 */
import {
  ACTIVITY_ACTIONS,
  ORDER_STATUS_VALUES,
  V2_SETTING_DEFAULTS,
  activityGroupOf,
  addDays,
  tashkentDate,
  toIsoDay,
  trackStats,
  type ActivityEvent,
  type ActivityFeed,
  type ActivityGroup,
  type ActivityMetricKey,
  type ActivityRanking,
  type ActivitySummary,
  type ActivityUser,
  type ActivityUserDay,
  type RankingPeriod,
  type Role as RoleT,
} from '@barff/shared';
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, ne } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { dayEnd, dayStart, resolveRange, todayIso } from '../finance/common';
import { readSettings } from '../orders/service';
import { pointsBetween } from '../tracking/service';

const MIN = 60_000;
const TASHKENT_MS = 5 * 60 * MIN;

interface Range {
  from: string;
  to: string;
  start: Date;
  end: Date;
}

interface EventRow {
  id: number;
  at: Date;
  actorId: number | null;
  role: RoleT | null;
  toStatus: string;
  orderId: number;
  orderPublicId: string;
  number: string;
  total: number;
  shopName: string;
  lat: number | null;
  lng: number | null;
}

interface LogRow {
  id: number;
  at: Date;
  userId: number | null;
  role: RoleT | null;
  action: string;
  entity: string;
  entityId: string;
  summary: string;
  amount: number | null;
  lat: number | null;
  lng: number | null;
}

interface OrderRow {
  id: number;
  publicId: string;
  number: string;
  shopId: number;
  shopName: string;
  agentId: number | null;
  courierId: number | null;
  status: (typeof s.orders.$inferSelect)['status'];
  total: number;
  createdAt: Date;
  createdDistanceM: number | null;
  acceptedAt: Date | null;
  deliveredAt: Date | null;
  deliveryDate: string;
  deliverySlot: string;
  cashCollected: number | null;
}

const hourOf = (d: Date) => new Date(d.getTime() + TASHKENT_MS).getUTCHours();

async function loadEvents(db: Db, r: Range, userId?: number): Promise<EventRow[]> {
  const rows = await db
    .select({
      id: s.orderEvents.id,
      at: s.orderEvents.createdAt,
      actorId: s.orderEvents.actorId,
      role: s.orderEvents.actorRole,
      fromStatus: s.orderEvents.fromStatus,
      toStatus: s.orderEvents.toStatus,
      orderId: s.orders.id,
      orderPublicId: s.orders.publicId,
      number: s.orders.number,
      total: s.orders.total,
      shopName: s.shops.name,
      lat: s.orderEvents.lat,
      lng: s.orderEvents.lng,
    })
    .from(s.orderEvents)
    .innerJoin(s.orders, eq(s.orders.id, s.orderEvents.orderId))
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .where(
      and(
        gte(s.orderEvents.createdAt, r.start),
        lt(s.orderEvents.createdAt, r.end),
        userId === undefined ? undefined : eq(s.orderEvents.actorId, userId),
      ),
    )
    .orderBy(asc(s.orderEvents.createdAt), asc(s.orderEvents.id))
    .limit(50_000);
  // B101: "qayta yuborildi" (FAILED → FAILED) — holat o'zgarishi emas, faoliyatga kirmaydi.
  return rows.filter((e) => !(e.fromStatus === 'FAILED' && e.toStatus === 'FAILED'));
}

async function loadLogs(db: Db, r: Range, userId?: number): Promise<LogRow[]> {
  return db
    .select({
      id: s.activityLog.id,
      at: s.activityLog.createdAt,
      userId: s.activityLog.userId,
      role: s.activityLog.role,
      action: s.activityLog.action,
      entity: s.activityLog.entity,
      entityId: s.activityLog.entityId,
      summary: s.activityLog.summary,
      amount: s.activityLog.amount,
      lat: s.activityLog.lat,
      lng: s.activityLog.lng,
    })
    .from(s.activityLog)
    .where(
      and(
        gte(s.activityLog.createdAt, r.start),
        lt(s.activityLog.createdAt, r.end),
        userId === undefined ? undefined : eq(s.activityLog.userId, userId),
      ),
    )
    .orderBy(asc(s.activityLog.createdAt), asc(s.activityLog.id))
    .limit(50_000);
}

const orderCols = {
  id: s.orders.id,
  publicId: s.orders.publicId,
  number: s.orders.number,
  shopId: s.orders.shopId,
  shopName: s.shops.name,
  agentId: s.orders.agentId,
  courierId: s.orders.courierId,
  status: s.orders.status,
  total: s.orders.total,
  createdAt: s.orders.createdAt,
  createdDistanceM: s.orders.createdDistanceM,
  acceptedAt: s.orders.acceptedAt,
  deliveredAt: s.orders.deliveredAt,
  deliveryDate: s.orders.deliveryDate,
  deliverySlot: s.orders.deliverySlot,
  cashCollected: s.orders.cashCollected,
};

async function ordersCreated(db: Db, r: Range): Promise<OrderRow[]> {
  return db
    .select(orderCols)
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .where(
      and(
        isNull(s.orders.deletedAt),
        gte(s.orders.createdAt, r.start),
        lt(s.orders.createdAt, r.end),
      ),
    )
    .limit(50_000);
}

async function ordersByIds(db: Db, ids: number[]): Promise<OrderRow[]> {
  if (ids.length === 0) return [];
  return db
    .select(orderCols)
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .where(inArray(s.orders.id, ids));
}

/** Yetkazish oralig'i oxiri ("09:00-13:00" → 13:00 Toshkent) — kechikish uchun. */
export function slotEnd(deliveryDate: string, slot: string): Date | null {
  const m = /-(\d{2}):(\d{2})$/.exec(slot);
  if (!m) return null;
  return new Date(dayStart(deliveryDate).getTime() + (Number(m[1]) * 60 + Number(m[2])) * MIN);
}

async function farLimit(db: Db): Promise<number> {
  const v = (await readSettings(db, ['order_far_from_shop_m'])).get('order_far_from_shop_m');
  return typeof v === 'number' ? v : V2_SETTING_DEFAULTS.order_far_from_shop_m;
}

const avg = (xs: number[]) =>
  xs.length === 0 ? 0 : Math.round(xs.reduce((a, x) => a + x, 0) / xs.length);

interface StaffRow {
  id: number;
  publicId: string;
  name: string;
  role: RoleT;
  avatarUrl: string | null;
  isActive: boolean;
}

async function staff(db: Db): Promise<StaffRow[]> {
  return db
    .select({
      id: s.users.id,
      publicId: s.users.publicId,
      name: s.users.fullName,
      role: s.users.role,
      avatarUrl: s.users.avatarUrl,
      isActive: s.users.isActive,
    })
    .from(s.users)
    .where(and(ne(s.users.role, 'VENDOR'), isNull(s.users.deletedAt)))
    .orderBy(asc(s.users.fullName));
}

interface Computed {
  users: ActivityUser[];
  totals: ActivitySummary['totals'];
}

/** Hamma xodimlar bo'yicha ko'rsatkichlar (Faoliyat, eksport va Telegram hisobotida bir xil). */
async function compute(db: Db, r: Range, onlyUser?: number): Promise<Computed> {
  const [people, events, logs, created, far, trips] = await Promise.all([
    staff(db),
    loadEvents(db, r, onlyUser),
    loadLogs(db, r, onlyUser),
    ordersCreated(db, r),
    farLimit(db),
    db
      .select({
        courierId: s.deliveryTrips.courierId,
        total: s.deliveryTrips.cashTotal,
        counted: s.deliveryTrips.cashCounted,
      })
      .from(s.deliveryTrips)
      .where(
        and(
          eq(s.deliveryTrips.cashHandedOver, true),
          gte(s.deliveryTrips.handedOverAt, r.start),
          lt(s.deliveryTrips.handedOverAt, r.end),
        ),
      ),
  ]);
  const eventOrders = await ordersByIds(db, [...new Set(events.map((e) => e.orderId))]);
  const orderById = new Map([...created, ...eventOrders].map((o) => [o.id, o]));
  // Yig'ilgan bloklar (READY o'tishidagi buyurtmalar).
  const readyIds = [...new Set(events.filter((e) => e.toStatus === 'READY').map((e) => e.orderId))];
  const packRows =
    readyIds.length === 0
      ? []
      : await db
          .select({
            orderId: s.orderItems.orderId,
            qty: s.orderItems.qtyPacks,
            picked: s.orderItems.pickedQty,
          })
          .from(s.orderItems)
          .where(inArray(s.orderItems.orderId, readyIds));
  const packsOf = new Map<number, number>();
  for (const p of packRows)
    packsOf.set(p.orderId, (packsOf.get(p.orderId) ?? 0) + (p.picked ?? p.qty));

  const users: ActivityUser[] = [];
  let totalKm = 0;
  for (const u of people) {
    if (onlyUser !== undefined && u.id !== onlyUser) continue;
    const group = activityGroupOf(u.role);
    if (!group) continue;
    const ev = events.filter((e) => e.actorId === u.id);
    const lg = logs.filter((l) => l.userId === u.id);
    const times = [...ev.map((e) => e.at), ...lg.map((l) => l.at)].sort(
      (a, b) => a.getTime() - b.getTime(),
    );
    const hours = Array.from({ length: 24 }, () => 0);
    for (const t of times) hours[hourOf(t)] = (hours[hourOf(t)] ?? 0) + 1;
    const to = (st: string) => ev.filter((e) => e.toStatus === st);
    const m: Partial<Record<ActivityMetricKey, number>> = {};
    if (group === 'AGENT') {
      const mine = created.filter((o) => o.agentId === u.id);
      const alive = mine.filter((o) => o.status !== 'CANCELLED' && o.status !== 'REJECTED');
      const amount = alive.reduce((a, o) => a + o.total, 0);
      m.orders = mine.length;
      m.amount = amount;
      m.shopsVisited = new Set(mine.map((o) => o.shopId)).size;
      m.newShops = lg.filter((l) => l.action === 'SHOP_CREATED').length;
      m.cancelled = mine.filter((o) => o.status === 'CANCELLED').length;
      m.avgCheck = alive.length === 0 ? 0 : Math.round(amount / alive.length);
      m.farFromShop = mine.filter((o) => (o.createdDistanceM ?? 0) > far).length;
    } else if (group === 'WAREHOUSE') {
      const picked = to('READY');
      m.confirmed =
        to('CONFIRMED').length +
        to('PICKING').filter(
          (p) => !ev.some((e) => e.orderId === p.orderId && e.toStatus === 'CONFIRMED'),
        ).length;
      m.picked = picked.length;
      m.packs = picked.reduce((a, e) => a + (packsOf.get(e.orderId) ?? 0), 0);
      m.avgPickMin = avg(
        picked.flatMap((e) => {
          const st = ev.find((x) => x.orderId === e.orderId && x.toStatus === 'PICKING');
          return st ? [(e.at.getTime() - st.at.getTime()) / MIN] : [];
        }),
      );
      m.shortages = to('PICK_ISSUE').length;
      m.handedOver = to('ASSIGNED').length;
    } else if (group === 'COURIER') {
      const done = to('DELIVERED');
      const doneOrders = done.flatMap((e) => orderById.get(e.orderId) ?? []);
      m.delivered = done.length;
      m.failed = to('FAILED').length;
      m.avgDeliveryMin = avg(
        doneOrders.flatMap((o) =>
          o.acceptedAt && o.deliveredAt
            ? [(o.deliveredAt.getTime() - o.acceptedAt.getTime()) / MIN]
            : [],
        ),
      );
      m.late = doneOrders.filter((o) => {
        const end = slotEnd(o.deliveryDate, o.deliverySlot);
        return end !== null && o.deliveredAt !== null && o.deliveredAt > end;
      }).length;
      m.cashCollected = doneOrders.reduce((a, o) => a + (o.cashCollected ?? 0), 0);
      m.cashHandedOver = trips
        .filter((t) => t.courierId === u.id)
        .reduce((a, t) => a + (t.counted ?? t.total), 0);
      const points = await pointsBetween(db, u.id, r.start, r.end);
      const km = Math.round(trackStats(points).distanceKm * 10) / 10;
      m.distanceKm = km;
      totalKm += km;
    } else {
      const pays = lg.filter((l) => l.action === 'PAYMENT_RECEIVED');
      m.confirmed = to('CONFIRMED').length;
      m.edited = lg.filter((l) => l.action === 'ORDER_EDITED').length;
      m.rejected = to('REJECTED').length;
      m.payments = pays.length;
      m.paymentsAmount = pays.reduce((a, l) => a + (l.amount ?? 0), 0);
      m.assigned = to('ASSIGNED').length;
    }
    if (!u.isActive && times.length === 0) continue;
    users.push({
      id: u.publicId,
      name: u.name,
      role: u.role,
      group,
      avatarUrl: u.avatarUrl,
      firstAt: times[0]?.toISOString() ?? null,
      lastAt: times.at(-1)?.toISOString() ?? null,
      hours,
      actions: times.length,
      metrics: m,
    });
  }
  users.sort((a, b) => b.actions - a.actions || a.name.localeCompare(b.name));
  const aliveCreated = created.filter((o) => o.status !== 'CANCELLED' && o.status !== 'REJECTED');
  const deliveredEv = events.filter((e) => e.toStatus === 'DELIVERED');
  return {
    users,
    totals: {
      orders: created.length,
      amount: aliveCreated.reduce((a, o) => a + o.total, 0),
      newShops: logs.filter((l) => l.action === 'SHOP_CREATED').length,
      pickedPacks: readyIds.reduce((a, id) => a + (packsOf.get(id) ?? 0), 0),
      delivered: deliveredEv.length,
      failed: events.filter((e) => e.toStatus === 'FAILED').length,
      cashCollected: deliveredEv.reduce(
        (a, e) => a + (orderById.get(e.orderId)?.cashCollected ?? 0),
        0,
      ),
      distanceKm: Math.round(totalKm * 10) / 10,
    },
  };
}

export function activityRange(q: { from?: string | undefined; to?: string | undefined }): Range {
  const today = todayIso();
  const r = resolveRange({ from: q.from ?? q.to ?? today, to: q.to ?? q.from ?? today });
  if (r.end.getTime() - r.start.getTime() > 32 * 24 * 60 * MIN) {
    throw AppError.badRequest('Davr 31 kundan oshmasin');
  }
  return r;
}

export async function activitySummary(
  db: Db,
  q: { from?: string | undefined; to?: string | undefined; group?: ActivityGroup | undefined },
): Promise<ActivitySummary> {
  const r = activityRange(q);
  const c = await compute(db, r);
  return {
    from: r.from,
    to: r.to,
    totals: c.totals,
    users: q.group ? c.users.filter((u) => u.group === q.group) : c.users,
  };
}

function eventOf(
  e: EventRow,
  names: Map<number, string>,
  publics: Map<number, string>,
): ActivityEvent {
  return {
    id: `e${String(e.id)}`,
    at: e.at.toISOString(),
    userId: e.actorId === null ? null : (publics.get(e.actorId) ?? null),
    userName: e.actorId === null ? null : (names.get(e.actorId) ?? null),
    role: e.role,
    action: `STATUS:${e.toStatus}`,
    summary: `${e.number} — ${e.shopName}`,
    amount: e.total,
    orderId: e.orderPublicId,
    lat: e.lat,
    lng: e.lng,
  };
}

function logOf(l: LogRow, names: Map<number, string>, publics: Map<number, string>): ActivityEvent {
  return {
    id: `a${String(l.id)}`,
    at: l.at.toISOString(),
    userId: l.userId === null ? null : (publics.get(l.userId) ?? null),
    userName: l.userId === null ? null : (names.get(l.userId) ?? null),
    role: l.role,
    action: l.action,
    summary: l.summary,
    amount: l.amount,
    orderId: l.entity === 'order' ? l.entityId : null,
    lat: l.lat,
    lng: l.lng,
  };
}

/** `ORDER_CREATED` jurnali va `NEW` hodisasi bir xil amal — lentada bittasi qoladi. */
function merge(events: EventRow[], logs: LogRow[], people: StaffRow[]): ActivityEvent[] {
  const names = new Map(people.map((p) => [p.id, p.name]));
  const publics = new Map(people.map((p) => [p.id, p.publicId]));
  return [
    ...events.filter((e) => e.toStatus !== 'NEW').map((e) => eventOf(e, names, publics)),
    ...logs.map((l) => logOf(l, names, publics)),
  ].sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
}

async function userByPublic(db: Db, publicId: string): Promise<StaffRow> {
  const [u] = await db
    .select({
      id: s.users.id,
      publicId: s.users.publicId,
      name: s.users.fullName,
      role: s.users.role,
      avatarUrl: s.users.avatarUrl,
      isActive: s.users.isActive,
    })
    .from(s.users)
    .where(and(eq(s.users.publicId, publicId), ne(s.users.role, 'VENDOR')))
    .limit(1);
  if (!u) throw AppError.notFound('Xodim topilmadi');
  return u;
}

export async function activityUserDay(
  db: Db,
  userPublicId: string,
  date: string | undefined,
): Promise<ActivityUserDay> {
  const u = await userByPublic(db, userPublicId);
  const day = date ?? todayIso();
  const r = activityRange({ from: day, to: day });
  const c = await compute(db, r, u.id);
  const user = c.users[0];
  const group = activityGroupOf(u.role);
  if (!group) throw AppError.notFound('Xodim topilmadi');
  const [events, logs] = await Promise.all([loadEvents(db, r, u.id), loadLogs(db, r, u.id)]);
  const timeline = merge(events, logs, [u]).reverse();
  // Diler: o'zi olgan buyurtmalar ham (hodisa `NEW` — lentadan chiqarilgan).
  const own =
    group === 'AGENT'
      ? (await ordersCreated(db, r)).filter((o) => o.agentId === u.id)
      : await ordersByIds(db, [...new Set(events.map((e) => e.orderId))]);
  const visits: ActivityUserDay['visits'] = [];
  if (group === 'AGENT') {
    const shopIds = [...new Set(own.map((o) => o.shopId))];
    const shops =
      shopIds.length === 0
        ? []
        : await db
            .select({
              id: s.shops.id,
              publicId: s.shops.publicId,
              name: s.shops.name,
              lat: s.shops.lat,
              lng: s.shops.lng,
            })
            .from(s.shops)
            .where(inArray(s.shops.id, shopIds));
    const byId = new Map(shops.map((x) => [x.id, x]));
    const seen = new Set<number>();
    for (const o of [...own].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
      const sh = byId.get(o.shopId);
      if (!sh || seen.has(sh.id) || sh.lat === null || sh.lng === null) continue;
      seen.add(sh.id);
      visits.push({
        n: visits.length + 1,
        shopId: sh.publicId,
        name: sh.name,
        lat: sh.lat,
        lng: sh.lng,
        at: o.createdAt.toISOString(),
      });
    }
  }
  const track: [number, number][] =
    group === 'COURIER'
      ? (await pointsBetween(db, u.id, r.start, r.end)).map((p) => [p.lat, p.lng])
      : [];
  // Iz juda uzun bo'lsa — har N-nuqta (xarita uchun yetarli).
  const step = Math.max(1, Math.ceil(track.length / 2000));
  return {
    date: day,
    user: user ?? {
      id: u.publicId,
      name: u.name,
      role: u.role,
      group,
      avatarUrl: u.avatarUrl,
      firstAt: null,
      lastAt: null,
      hours: Array.from({ length: 24 }, () => 0),
      actions: 0,
      metrics: {},
    },
    timeline,
    visits,
    track: track.filter((_, i) => i % step === 0 || i === track.length - 1),
    orders: own
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((o) => ({
        id: o.publicId,
        number: o.number,
        shopName: o.shopName,
        status: o.status,
        total: o.total,
        at: o.createdAt.toISOString(),
      })),
  };
}

function statusOf(v: string): (typeof ORDER_STATUS_VALUES)[number] {
  const hit = ORDER_STATUS_VALUES.find((x) => x === v);
  if (!hit) throw AppError.badRequest('Noma’lum harakat');
  return hit;
}

function actionOf(v: string): (typeof ACTIVITY_ACTIONS)[number] {
  const hit = ACTIVITY_ACTIONS.find((x) => x === v);
  if (!hit) throw AppError.badRequest('Noma’lum harakat');
  return hit;
}

export async function activityFeed(
  db: Db,
  q: {
    since?: string | undefined;
    before?: string | undefined;
    userId?: string | undefined;
    action?: string | undefined;
    limit: number;
  },
  now = new Date(),
): Promise<ActivityFeed> {
  const people = await staff(db);
  const uid = q.userId ? people.find((p) => p.publicId === q.userId)?.id : undefined;
  if (q.userId && uid === undefined) return { items: [], serverTime: now.toISOString() };
  const end = q.before ? new Date(q.before) : new Date(now.getTime() + MIN);
  const start = q.since ? new Date(q.since) : new Date(end.getTime() - 7 * 24 * 60 * MIN);
  const status = q.action?.startsWith('STATUS:') ? q.action.slice(7) : null;
  const wantLogs = !q.action || status === null;
  const wantEvents = !q.action || status !== null;
  const [events, logs] = await Promise.all([
    wantEvents
      ? db
          .select({
            id: s.orderEvents.id,
            at: s.orderEvents.createdAt,
            actorId: s.orderEvents.actorId,
            role: s.orderEvents.actorRole,
            toStatus: s.orderEvents.toStatus,
            orderId: s.orders.id,
            orderPublicId: s.orders.publicId,
            number: s.orders.number,
            total: s.orders.total,
            shopName: s.shops.name,
            lat: s.orderEvents.lat,
            lng: s.orderEvents.lng,
          })
          .from(s.orderEvents)
          .innerJoin(s.orders, eq(s.orders.id, s.orderEvents.orderId))
          .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
          .where(
            and(
              q.since ? gt(s.orderEvents.createdAt, start) : gte(s.orderEvents.createdAt, start),
              lt(s.orderEvents.createdAt, end),
              ne(s.orderEvents.toStatus, 'NEW'),
              uid === undefined ? undefined : eq(s.orderEvents.actorId, uid),
              status ? eq(s.orderEvents.toStatus, statusOf(status)) : undefined,
            ),
          )
          .orderBy(desc(s.orderEvents.createdAt), desc(s.orderEvents.id))
          .limit(q.limit)
      : Promise.resolve([] as EventRow[]),
    wantLogs
      ? db
          .select({
            id: s.activityLog.id,
            at: s.activityLog.createdAt,
            userId: s.activityLog.userId,
            role: s.activityLog.role,
            action: s.activityLog.action,
            entity: s.activityLog.entity,
            entityId: s.activityLog.entityId,
            summary: s.activityLog.summary,
            amount: s.activityLog.amount,
            lat: s.activityLog.lat,
            lng: s.activityLog.lng,
          })
          .from(s.activityLog)
          .where(
            and(
              q.since ? gt(s.activityLog.createdAt, start) : gte(s.activityLog.createdAt, start),
              lt(s.activityLog.createdAt, end),
              uid === undefined ? undefined : eq(s.activityLog.userId, uid),
              q.action ? eq(s.activityLog.action, actionOf(q.action)) : undefined,
            ),
          )
          .orderBy(desc(s.activityLog.createdAt), desc(s.activityLog.id))
          .limit(q.limit)
      : Promise.resolve([] as LogRow[]),
  ]);
  return {
    items: merge(events, logs, people).slice(0, q.limit),
    serverTime: now.toISOString(),
  };
}

export async function activityRanking(
  db: Db,
  period: RankingPeriod,
  now = new Date(),
): Promise<ActivityRanking> {
  const today = tashkentDate(now);
  const to = toIsoDay(today);
  const from = toIsoDay(addDays(today, period === 'week' ? -6 : -29));
  const r = { from, to, start: dayStart(from), end: dayEnd(to) };
  const [people, created, events] = await Promise.all([
    staff(db),
    ordersCreated(db, r),
    loadEvents(db, r),
  ]);
  const doneIds = [
    ...new Set(events.filter((e) => e.toStatus === 'DELIVERED').map((e) => e.orderId)),
  ];
  const done = new Map((await ordersByIds(db, doneIds)).map((o) => [o.id, o]));
  const row = (p: StaffRow, value: number, extra: number | null) => ({
    id: p.publicId,
    name: p.name,
    avatarUrl: p.avatarUrl,
    value,
    extra,
  });
  const agents = people
    .filter((p) => p.role === 'AGENT')
    .map((p) => {
      const mine = created.filter(
        (o) => o.agentId === p.id && o.status !== 'CANCELLED' && o.status !== 'REJECTED',
      );
      return row(
        p,
        mine.reduce((a, o) => a + o.total, 0),
        mine.length,
      );
    })
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value);
  const couriers = people
    .filter((p) => p.role === 'COURIER')
    .map((p) => {
      const mine = events.filter((e) => e.actorId === p.id && e.toStatus === 'DELIVERED');
      const onTime = mine.filter((e) => {
        const o = done.get(e.orderId);
        const end = o ? slotEnd(o.deliveryDate, o.deliverySlot) : null;
        return end === null || e.at <= end;
      }).length;
      return row(
        p,
        mine.length,
        mine.length === 0 ? null : Math.round((onTime / mine.length) * 100),
      );
    })
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value || (b.extra ?? 0) - (a.extra ?? 0));
  const warehouse = people
    .filter((p) => p.role === 'WAREHOUSE')
    .map((p) => {
      const ev = events.filter((e) => e.actorId === p.id);
      const durations = ev
        .filter((e) => e.toStatus === 'READY')
        .flatMap((e) => {
          const st = ev.find((x) => x.orderId === e.orderId && x.toStatus === 'PICKING');
          return st ? [(e.at.getTime() - st.at.getTime()) / MIN] : [];
        });
      return row(p, avg(durations), ev.filter((e) => e.toStatus === 'READY').length);
    })
    .filter((x) => (x.extra ?? 0) > 0)
    .sort((a, b) => a.value - b.value);
  return { period, from, to, agents, couriers, warehouse };
}

/** Kunlik qisqa hisobot (Telegram 20:00, docs/12) uchun — eng faol xodimlar. */
export async function activityDigest(db: Db, date: string): Promise<Computed> {
  return compute(db, activityRange({ from: date, to: date }));
}
