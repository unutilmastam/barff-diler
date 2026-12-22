import {
  ACTIVE_ORDER_STATUSES,
  STOCK_HELD_STATUSES,
  V2_SETTING_DEFAULTS,
  type AdminOrderCard,
  type AdminOrderDetail,
  type AdminOrderList,
  type adminOrdersQuerySchema,
} from '@barff/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  like,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { z } from 'zod';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import type { AuthContext } from '../../plugins/auth';
import {
  canEditOrder,
  findOrder,
  getOrder,
  orderThumbs,
  pendingCredit,
  readSettings,
  requireAdminConfirmation,
} from './service';

/**
 * Admin nazorati (B11; docs/06 /admin/orders): Kanban/jadval ro'yxati va tafsilot
 * (magazin qarzi/limiti, diler, "magazindan uzoqda", qator bo'yicha qoldiq).
 */

type AdminOrdersQuery = z.output<typeof adminOrdersQuerySchema>;

const agentU = alias(s.users, 'agent_u');
const courierU = alias(s.users, 'courier_u');
const actorU = alias(s.users, 'actor_u');

function escapeLike(v: string): string {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}

async function farLimit(db: Db): Promise<number> {
  const v = (await readSettings(db, ['order_far_from_shop_m'])).get('order_far_from_shop_m');
  return typeof v === 'number' ? v : V2_SETTING_DEFAULTS.order_far_from_shop_m;
}

async function userIdByPublic(db: Db, publicId: string | undefined): Promise<number | null> {
  if (!publicId) return null;
  const [u] = await db
    .select({ id: s.users.id })
    .from(s.users)
    .where(eq(s.users.publicId, publicId))
    .limit(1);
  return u?.id ?? -1;
}

/** Oxirgi hodisa (kim, nima, qachon) — bitta so'rovda ("Ombor qabul qildi — Bobur, 09:31"). */
export async function lastEventsOf(
  db: Db,
  ids: number[],
): Promise<Map<number, AdminOrderCard['lastEvent']>> {
  const last = new Map<number, AdminOrderCard['lastEvent']>();
  if (ids.length > 0) {
    const latest = db
      .select({
        orderId: s.orderEvents.orderId,
        maxId: sql<number>`MAX(${s.orderEvents.id})`.as('max_id'),
      })
      .from(s.orderEvents)
      .where(inArray(s.orderEvents.orderId, ids))
      .groupBy(s.orderEvents.orderId)
      .as('latest');
    const evs = await db
      .select({
        orderId: s.orderEvents.orderId,
        from: s.orderEvents.fromStatus,
        to: s.orderEvents.toStatus,
        meta: s.orderEvents.meta,
        actorName: actorU.fullName,
        actorRole: s.orderEvents.actorRole,
        at: s.orderEvents.createdAt,
      })
      .from(s.orderEvents)
      .innerJoin(latest, eq(latest.maxId, s.orderEvents.id))
      .leftJoin(actorU, eq(actorU.id, s.orderEvents.actorId));
    for (const e of evs) {
      // B101: "qayta yuborildi" (FAILED → FAILED) — ombor "Tayyor" bosa oladi.
      const re = e.from === 'FAILED' && e.to === 'FAILED' ? e.meta?.rescheduledTo : undefined;
      last.set(e.orderId, {
        to: e.to,
        actorName: e.actorName,
        actorRole: e.actorRole,
        at: e.at.toISOString(),
        ...(typeof re === 'string' ? { rescheduledTo: re } : {}),
      });
    }
  }

  return last;
}

export async function adminOrders(db: Db, q: AdminOrdersQuery): Promise<AdminOrderList> {
  const [agentId, courierId] = await Promise.all([
    userIdByPublic(db, q.agentId),
    userIdByPublic(db, q.courierId),
  ]);
  const conds: (SQL | undefined)[] = [isNull(s.orders.deletedAt)];
  const statuses = q.status && q.status.length > 0 ? q.status : null;
  if (statuses) conds.push(inArray(s.orders.status, statuses));
  else if (q.view === 'active') conds.push(inArray(s.orders.status, [...ACTIVE_ORDER_STATUSES]));
  if (q.dateFrom) conds.push(gte(s.orders.deliveryDate, q.dateFrom));
  if (q.dateTo) conds.push(lte(s.orders.deliveryDate, q.dateTo));
  if (agentId !== null) conds.push(eq(s.orders.agentId, agentId));
  if (courierId !== null) conds.push(eq(s.orders.courierId, courierId));
  if (q.paymentMethod) conds.push(eq(s.orders.paymentMethod, q.paymentMethod));
  if (q.q) {
    const pattern = `%${escapeLike(q.q)}%`;
    const digits = q.q.replace(/\D/g, '');
    conds.push(
      or(
        like(s.orders.number, pattern),
        like(s.shops.name, pattern),
        like(s.shops.ownerFullName, pattern),
        digits.length >= 4 ? like(s.shops.ownerPhone, `%${digits}%`) : undefined,
      ),
    );
  }
  const where = and(...conds);
  const packs =
    sql`(SELECT COALESCE(SUM(${s.orderItems.qtyPacks}), 0) FROM ${s.orderItems} WHERE ${s.orderItems.orderId} = ${s.orders.id})`.mapWith(
      Number,
    );
  const offset = (q.page - 1) * q.limit;
  const [rows, [total], limit, agents, couriers] = await Promise.all([
    db
      .select({
        order: s.orders,
        shopId: s.shops.publicId,
        shopName: s.shops.name,
        packs,
        agentId: agentU.publicId,
        agentName: agentU.fullName,
        courierId: courierU.publicId,
        courierName: courierU.fullName,
      })
      .from(s.orders)
      .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
      .leftJoin(agentU, eq(agentU.id, s.orders.agentId))
      .leftJoin(courierU, eq(courierU.id, s.orders.courierId))
      .where(where)
      .orderBy(asc(s.orders.deliveryDate), desc(s.orders.createdAt), desc(s.orders.id))
      .limit(q.limit)
      .offset(offset),
    db
      .select({ n: count() })
      .from(s.orders)
      .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
      .where(where),
    farLimit(db),
    db
      .select({ id: s.users.publicId, name: s.users.fullName })
      .from(s.users)
      .where(and(eq(s.users.role, 'AGENT'), eq(s.users.isActive, true)))
      .orderBy(asc(s.users.fullName)),
    db
      .select({ id: s.users.publicId, name: s.users.fullName })
      .from(s.users)
      .where(and(eq(s.users.role, 'COURIER'), eq(s.users.isActive, true)))
      .orderBy(asc(s.users.fullName)),
  ]);

  const ids = rows.map((r) => r.order.id);
  const [last, thumbs] = await Promise.all([lastEventsOf(db, ids), orderThumbs(db, ids)]);

  return {
    items: rows.map((r) => ({
      thumbs: thumbs.get(r.order.id) ?? [],
      id: r.order.publicId,
      number: r.order.number,
      status: r.order.status,
      shopId: r.shopId,
      shopName: r.shopName,
      total: r.order.total,
      totalPacks: r.packs,
      paymentMethod: r.order.paymentMethod,
      paymentStatus: r.order.paymentStatus,
      deliveryDate: r.order.deliveryDate,
      deliverySlot: r.order.deliverySlot,
      createdAt: r.order.createdAt.toISOString(),
      updatedAt: r.order.updatedAt.toISOString(),
      clientId: r.order.clientId,
      source: r.order.source,
      agent: r.agentId && r.agentName ? { id: r.agentId, name: r.agentName } : null,
      courier: r.courierId && r.courierName ? { id: r.courierId, name: r.courierName } : null,
      farFromShop: r.order.createdDistanceM !== null && r.order.createdDistanceM > limit,
      lastEvent: last.get(r.order.id) ?? null,
      version: r.order.version,
    })),
    total: total?.n ?? 0,
    page: q.page,
    agents,
    couriers,
    serverTime: new Date().toISOString(),
  };
}

export async function adminOrderDetail(
  db: Db,
  auth: AuthContext,
  publicId: string,
): Promise<AdminOrderDetail> {
  const row = await findOrder(db, auth, publicId);
  const [order, [shop], [agent], stockRows, [orders], limit, gate] = await Promise.all([
    getOrder(db, auth, publicId),
    db.select().from(s.shops).where(eq(s.shops.id, row.shopId)).limit(1),
    row.agentId === null
      ? Promise.resolve([])
      : db
          .select({ id: s.users.publicId, name: s.users.fullName, phone: s.users.phone })
          .from(s.users)
          .where(eq(s.users.id, row.agentId))
          .limit(1),
    db
      .select({
        productId: s.products.publicId,
        onHand: s.stock.onHand,
        reserved: s.stock.reserved,
        // Qoldiq donada — buyurtma qatori ham donada.
        qty: sql<number>`${s.orderItems.qtyPacks} * ${s.orderItems.packSize} + ${s.orderItems.qtyLoose}`.mapWith(
          Number,
        ),
      })
      .from(s.orderItems)
      .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
      .leftJoin(s.stock, eq(s.stock.productId, s.orderItems.productId))
      .where(eq(s.orderItems.orderId, row.id)),
    db
      .select({ n: count() })
      .from(s.orders)
      .where(and(eq(s.orders.shopId, row.shopId), isNull(s.orders.deletedAt))),
    farLimit(db),
    requireAdminConfirmation(db),
  ]);
  if (!shop) throw AppError.notFound('Magazin topilmadi');
  const debt = shop.balance < 0 ? -shop.balance : 0;
  const pending = await pendingCredit(db, shop.id, row.id);
  const held = STOCK_HELD_STATUSES.includes(row.status);
  return {
    order,
    shop: {
      debt,
      creditLimit: shop.creditLimit,
      creditAvailable: Math.max(shop.creditLimit - debt - pending, 0),
      ordersCount: orders?.n ?? 0,
      extraPhone: shop.extraPhone,
      landmark: shop.landmark,
      status: shop.status,
    },
    agent: agent ?? null,
    distanceM: row.createdDistanceM,
    farFromShop: row.createdDistanceM !== null && row.createdDistanceM > limit,
    adminNote: row.adminNote,
    stock: stockRows.map((r) => {
      const onHand = r.onHand ?? 0;
      const reserved = r.reserved ?? 0;
      const heldByOrder = held ? r.qty : 0;
      return {
        productId: r.productId,
        onHand,
        reserved,
        available: onHand - reserved + heldByOrder,
        heldByOrder,
      };
    }),
    editable: canEditOrder(row, auth),
    canForce: auth.role === 'ADMIN',
    requireAdminConfirmation: gate,
  };
}

export async function setAdminNote(
  db: Db,
  auth: AuthContext,
  publicId: string,
  note: string | null,
): Promise<void> {
  const row = await findOrder(db, auth, publicId);
  // Ichki izoh holat/versiyaga ta'sir qilmaydi (dilerning tahririga xalaqit bermaydi).
  await db
    .update(s.orders)
    .set({ adminNote: note, updatedAt: row.updatedAt })
    .where(eq(s.orders.id, row.id));
}
