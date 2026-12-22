import {
  DEFAULT_COMPANY_REQUISITES,
  WAREHOUSE_QUEUE_STATUSES,
  WAREHOUSE_SENT_STATUSES,
  WAREHOUSE_SENT_TAB_STATUSES,
  WAREHOUSE_TAB_STATUSES,
  allowedTransitions,
  companyRequisitesSchema,
  isLate,
  type CompanyRequisites,
  type OrderStatus,
  type PickList,
  type StockList,
  type StockMovementList,
  type WarehouseCourier,
  type WarehouseOrderCard,
  type WarehouseOrderDetail,
  type WarehouseQueue,
  type WarehouseSentList,
  type pickListQuerySchema,
  type stockMovementInputSchema,
  type stockMovementsQuerySchema,
  type stockQuerySchema,
  type warehouseQueueQuerySchema,
  type warehouseSentQuerySchema,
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
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { z } from 'zod';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { imageUrl } from '../../lib/files';
import type { InvoiceData } from '../../lib/invoice-pdf';
import type { AuthContext } from '../../plugins/auth';
import { lastEventsOf } from '../orders/admin';
import { packedPhotoKey } from '../orders/pick';
import { orderThumbs, readSettings, requireAdminConfirmation } from '../orders/service';

/**
 * Ombor (B12; docs/02 §4.3, docs/06 Ombor): navbat, kunlik yig'ish ro'yxati, yig'ish varag'i,
 * kuryerlar (yuklamasi bilan), qoldiq va qo'lda harakatlar (kirim, tuzatish).
 */

const courierU = alias(s.users, 'wh_courier');
const userU = alias(s.users, 'wh_user');

/** Navbatdagi holatlar: `require_admin_confirmation` yoqilgan bo'lsa NEW ko'rinmaydi. */
function queueStatuses(adminGate: boolean) {
  return WAREHOUSE_QUEUE_STATUSES.filter((st) => !(adminGate && st === 'NEW'));
}

/** B63: omborchi nakladnoyni ko'ra oladigan holatlar (`invoiceData` bilan bir xil). */
export function warehouseInvoiceStatuses(adminGate: boolean): OrderStatus[] {
  return [...new Set([...queueStatuses(adminGate), ...WAREHOUSE_SENT_STATUSES])];
}

const linesSql =
  sql`(SELECT COUNT(*) FROM ${s.orderItems} WHERE ${s.orderItems.orderId} = ${s.orders.id})`.mapWith(
    Number,
  );
const pickedLinesSql =
  sql`(SELECT COUNT(*) FROM ${s.orderItems} WHERE ${s.orderItems.orderId} = ${s.orders.id} AND ${s.orderItems.pickedQty} = ${s.orderItems.qtyPacks} AND COALESCE(${s.orderItems.pickedLoose}, 0) = ${s.orderItems.qtyLoose})`.mapWith(
    Number,
  );
const packsSql =
  sql`(SELECT COALESCE(SUM(${s.orderItems.qtyPacks}), 0) FROM ${s.orderItems} WHERE ${s.orderItems.orderId} = ${s.orders.id})`.mapWith(
    Number,
  );

interface CardRow {
  order: typeof s.orders.$inferSelect;
  shopName: string;
  courierId: string | null;
  courierName: string | null;
  lines: number;
  pickedLines: number;
  packs: number;
}

function cardOf(
  r: CardRow,
  auth: AuthContext,
  adminGate: boolean,
  last: WarehouseOrderCard['lastEvent'],
  now: Date,
): WarehouseOrderCard {
  const o = r.order;
  return {
    id: o.publicId,
    number: o.number,
    status: o.status,
    shopName: r.shopName,
    addressText: o.addressSnapshot.addressText,
    deliveryDate: o.deliveryDate,
    deliverySlot: o.deliverySlot,
    paymentMethod: o.paymentMethod,
    totalPacks: r.packs,
    lines: r.lines,
    pickedLines: r.pickedLines,
    comment: o.comment,
    courier: r.courierId && r.courierName ? { id: r.courierId, name: r.courierName } : null,
    late: isLate(o, now),
    lastEvent: last,
    version: o.version,
    // B101: yetkazilmagan — admin/agent qayta yubormaguncha "Tayyor" yo'q.
    allowedTransitions: allowedTransitions(o.status, auth.role, {
      requireAdminConfirmation: adminGate,
    }).filter((t) => !(o.status === 'FAILED' && t === 'READY' && !last?.rescheduledTo)),
    thumbs: [],
  };
}

function cardSelect(db: Db) {
  return db
    .select({
      order: s.orders,
      shopName: s.shops.name,
      courierId: courierU.publicId,
      courierName: courierU.fullName,
      lines: linesSql,
      pickedLines: pickedLinesSql,
      packs: packsSql,
    })
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .leftJoin(courierU, eq(courierU.id, s.orders.courierId));
}

/** Eng shoshilinchi tepada: sana, oyna boshi, keyin qabul vaqti. */
const urgentOrder = [
  asc(s.orders.deliveryDate),
  asc(s.orders.deliverySlot),
  asc(s.orders.createdAt),
  asc(s.orders.id),
];

export async function warehouseQueue(
  db: Db,
  auth: AuthContext,
  q: z.output<typeof warehouseQueueQuerySchema>,
  now = new Date(),
): Promise<WarehouseQueue> {
  const adminGate = await requireAdminConfirmation(db);
  const conds: (SQL | undefined)[] = [
    isNull(s.orders.deletedAt),
    inArray(s.orders.status, queueStatuses(adminGate)),
  ];
  if (q.date) conds.push(eq(s.orders.deliveryDate, q.date));
  const rows = await cardSelect(db)
    .where(and(...conds))
    .orderBy(...urgentOrder)
    .limit(500);
  const ids = rows.map((r) => r.order.id);
  const [last, thumbs] = await Promise.all([lastEventsOf(db, ids), orderThumbs(db, ids)]);
  return {
    items: rows.map((r) => ({
      ...cardOf(r, auth, adminGate, last.get(r.order.id) ?? null, now),
      thumbs: thumbs.get(r.order.id) ?? [],
    })),
    requireAdminConfirmation: adminGate,
    serverTime: now.toISOString(),
  };
}

export async function warehouseOrder(
  db: Db,
  auth: AuthContext,
  publicId: string,
  now = new Date(),
): Promise<WarehouseOrderDetail> {
  const adminGate = await requireAdminConfirmation(db);
  const statusCond =
    auth.role === 'WAREHOUSE' ? inArray(s.orders.status, queueStatuses(adminGate)) : undefined;
  const [row] = await cardSelect(db)
    .where(and(eq(s.orders.publicId, publicId), isNull(s.orders.deletedAt), statusCond))
    .limit(1);
  if (!row) throw AppError.notFound('Buyurtma topilmadi');
  const o = row.order;
  const [[shop], items, events, last, photo] = await Promise.all([
    db
      .select({ phone: s.shops.ownerPhone, landmark: s.shops.landmark, agentName: userU.fullName })
      .from(s.orders)
      .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
      .leftJoin(userU, eq(userU.id, s.orders.agentId))
      .where(eq(s.orders.id, o.id))
      .limit(1),
    db
      .select({
        item: s.orderItems,
        publicId: s.products.publicId,
        flavor: s.products.flavor,
        location: s.stock.location,
        onHand: s.stock.onHand,
      })
      .from(s.orderItems)
      .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
      .leftJoin(s.stock, eq(s.stock.productId, s.orderItems.productId))
      .where(eq(s.orderItems.orderId, o.id))
      .orderBy(asc(s.stock.location), asc(s.orderItems.id)),
    db
      .select({
        to: s.orderEvents.toStatus,
        actorName: userU.fullName,
        note: s.orderEvents.note,
        at: s.orderEvents.createdAt,
      })
      .from(s.orderEvents)
      .leftJoin(userU, eq(userU.id, s.orderEvents.actorId))
      .where(eq(s.orderEvents.orderId, o.id))
      .orderBy(asc(s.orderEvents.createdAt), asc(s.orderEvents.id)),
    lastEventsOf(db, [o.id]),
    packedPhotoKey(db, o.id),
  ]);
  return {
    ...cardOf(row, auth, adminGate, last.get(o.id) ?? null, now),
    shopPhone: shop?.phone ?? '',
    landmark: shop?.landmark ?? null,
    agentName: shop?.agentName ?? null,
    items: items.map(({ item, publicId: pid, flavor, location, onHand }) => ({
      productId: pid,
      name: { uz: item.productSnapshot.nameUz, ru: item.productSnapshot.nameRu },
      imageUrl: imageUrl(item.productSnapshot.imageUrl),
      flavor,
      volumeMl: item.productSnapshot.volumeMl,
      measureUnit: item.productSnapshot.measureUnit ?? 'ml',
      packSize: item.packSize,
      qtyPacks: item.qtyPacks,
      qtyLoose: item.qtyLoose,
      pickedQty: item.pickedQty,
      pickedLoose: item.pickedLoose,
      pickNote: item.pickNote,
      isBonus: item.isBonus,
      location: location ?? null,
      onHand: onHand ?? 0,
    })),
    packedPhotoUrl: photo ? imageUrl(photo) : null,
    events: events.map((e) => ({
      to: e.to,
      actorName: e.actorName,
      note: e.note,
      at: e.at.toISOString(),
    })),
  };
}

/** Kunlik jami: shu kunga hali yig'ilmagan buyurtmalardagi mahsulotlar (javon tartibida). */
export async function pickList(db: Db, q: z.output<typeof pickListQuerySchema>): Promise<PickList> {
  const adminGate = await requireAdminConfirmation(db);
  const statuses = WAREHOUSE_TAB_STATUSES.pick.filter((st) => !(adminGate && st === 'NEW'));
  const where = and(
    isNull(s.orders.deletedAt),
    eq(s.orders.deliveryDate, q.date),
    inArray(s.orders.status, [...statuses]),
  );
  const rows = await db
    .select({
      productId: s.products.publicId,
      nameUz: s.products.nameUz,
      nameRu: s.products.nameRu,
      image: s.products.imageUrl,
      flavor: s.products.flavor,
      volumeMl: s.products.volumeMl,
      measureUnit: s.products.measureUnit,
      location: s.stock.location,
      onHand: s.stock.onHand,
      reserved: s.stock.reserved,
      packs: sql<number>`SUM(${s.orderItems.qtyPacks})`.mapWith(Number),
      loose: sql<number>`SUM(${s.orderItems.qtyLoose})`.mapWith(Number),
      packSize: s.products.packSize,
      orders: sql<number>`COUNT(DISTINCT ${s.orders.id})`.mapWith(Number),
    })
    .from(s.orderItems)
    .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
    .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
    .leftJoin(s.stock, eq(s.stock.productId, s.products.id))
    .where(where)
    .groupBy(
      s.products.id,
      s.products.publicId,
      s.products.nameUz,
      s.products.nameRu,
      s.products.imageUrl,
      s.products.flavor,
      s.products.volumeMl,
      s.products.measureUnit,
      s.products.packSize,
      s.stock.location,
      s.stock.onHand,
      s.stock.reserved,
    )
    .orderBy(asc(s.stock.location), asc(s.products.sort), asc(s.products.id));
  const [orders] = await db.select({ n: count() }).from(s.orders).where(where);
  return {
    date: q.date,
    lines: rows.map((r) => ({
      productId: r.productId,
      name: { uz: r.nameUz, ru: r.nameRu },
      imageUrl: imageUrl(r.image),
      flavor: r.flavor,
      volumeMl: r.volumeMl,
      measureUnit: r.measureUnit,
      location: r.location ?? null,
      packs: r.packs,
      loose: r.loose,
      packSize: r.packSize,
      orders: r.orders,
      onHand: r.onHand ?? 0,
      available: (r.onHand ?? 0) - (r.reserved ?? 0),
    })),
    totalPacks: rows.reduce((a, r) => a + r.packs, 0),
    orders: orders?.n ?? 0,
  };
}

/** Kuryerlar: holat, hozirgi yuklama (faol buyurtmalar), bugun yetkazilgan. Bo'shlar tepada. */
export async function warehouseCouriers(db: Db, now = new Date()): Promise<WarehouseCourier[]> {
  const dayStart = new Date(now.getTime() + 5 * 3_600_000);
  dayStart.setUTCHours(0, 0, 0, 0);
  const todayUtc = new Date(dayStart.getTime() - 5 * 3_600_000);
  const active = ['ASSIGNED', 'ACCEPTED', 'ON_THE_WAY'] as const;
  const [users, load, packs, delivered] = await Promise.all([
    db
      .select({
        uid: s.users.id,
        id: s.users.publicId,
        name: s.users.fullName,
        phone: s.users.phone,
        vehicle: s.users.vehicle,
        avatarUrl: s.users.avatarUrl,
        status: s.users.courierStatus,
      })
      .from(s.users)
      .where(and(eq(s.users.role, 'COURIER'), eq(s.users.isActive, true)))
      .orderBy(asc(s.users.fullName)),
    db
      .select({ courierId: s.orders.courierId, n: count() })
      .from(s.orders)
      .where(and(inArray(s.orders.status, [...active]), isNull(s.orders.deletedAt)))
      .groupBy(s.orders.courierId),
    db
      .select({
        courierId: s.orders.courierId,
        n: sql<number>`COALESCE(SUM(${s.orderItems.qtyPacks}), 0)`.mapWith(Number),
      })
      .from(s.orderItems)
      .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
      .where(and(inArray(s.orders.status, [...active]), isNull(s.orders.deletedAt)))
      .groupBy(s.orders.courierId),
    db
      .select({ courierId: s.orders.courierId, n: count() })
      .from(s.orders)
      .where(and(eq(s.orders.status, 'DELIVERED'), gte(s.orders.deliveredAt, todayUtc)))
      .groupBy(s.orders.courierId),
  ]);
  const by = (rows: { courierId: number | null; n: number }[]) =>
    new Map(rows.map((r) => [r.courierId, r.n]));
  const loadBy = by(load);
  const packsBy = by(packs);
  const deliveredBy = by(delivered);
  const rows = users.map((u) => ({
    id: u.id,
    name: u.name,
    phone: u.phone,
    vehicle: u.vehicle,
    avatarUrl: u.avatarUrl,
    status: u.status ?? null,
    activeOrders: loadBy.get(u.uid) ?? 0,
    activePacks: packsBy.get(u.uid) ?? 0,
    deliveredToday: deliveredBy.get(u.uid) ?? 0,
  }));
  const rank = (c: WarehouseCourier) => (c.status === 'OFF' ? 2 : c.activeOrders > 0 ? 1 : 0);
  return rows.sort((a, b) => rank(a) - rank(b) || a.activeOrders - b.activeOrders);
}

/* ------------------------------------------------------------------ qoldiq */

function escapeLike(v: string): string {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function stockList(db: Db, q: z.output<typeof stockQuerySchema>): Promise<StockList> {
  const conds: (SQL | undefined)[] = [isNull(s.products.deletedAt)];
  if (q.q) {
    const p = `%${escapeLike(q.q)}%`;
    conds.push(
      or(like(s.products.nameUz, p), like(s.products.nameRu, p), like(s.stock.location, p)),
    );
  }
  const rows = await db
    .select({ p: s.products, st: s.stock })
    .from(s.products)
    .leftJoin(s.stock, eq(s.stock.productId, s.products.id))
    .where(and(...conds))
    .orderBy(asc(s.products.sort), asc(s.products.id));
  const items = rows.map(({ p, st }) => {
    const onHand = st?.onHand ?? 0;
    const reserved = st?.reserved ?? 0;
    const minLevel = st?.minLevel ?? 0;
    const available = onHand - reserved;
    return {
      productId: p.publicId,
      name: { uz: p.nameUz, ru: p.nameRu },
      imageUrl: imageUrl(p.imageUrl),
      flavor: p.flavor,
      volumeMl: p.volumeMl,
      measureUnit: p.measureUnit,
      packSize: p.packSize,
      isActive: p.isActive,
      onHand,
      reserved,
      available,
      minLevel,
      location: st?.location ?? null,
      low: available < minLevel || (p.isActive && available <= 0),
    };
  });
  return { items: q.low ? items.filter((i) => i.low) : items };
}

/** Kirim (`IN`, ishlab chiqarishdan) yoki tuzatish (`ADJUST`, ±, sabab). `on_hand` manfiy bo'lmaydi. */
export async function addStockMovement(
  db: Db,
  auth: AuthContext,
  input: z.output<typeof stockMovementInputSchema>,
): Promise<StockList['items'][number]> {
  const [product] = await db
    .select({ id: s.products.id })
    .from(s.products)
    .where(and(eq(s.products.publicId, input.productId), isNull(s.products.deletedAt)))
    .limit(1);
  if (!product) throw AppError.notFound('Mahsulot topilmadi');
  await db.transaction(async (tx) => {
    await tx
      .insert(s.stock)
      .values({ productId: product.id })
      .onDuplicateKeyUpdate({ set: { productId: product.id } });
    const [row] = await tx
      .select()
      .from(s.stock)
      .where(eq(s.stock.productId, product.id))
      .for('update');
    const onHand = row?.onHand ?? 0;
    if (onHand + input.qty < 0) {
      throw AppError.conflict('Omborda buncha yo‘q', { onHand });
    }
    await tx
      .update(s.stock)
      .set({ onHand: onHand + input.qty })
      .where(eq(s.stock.productId, product.id));
    await tx.insert(s.stockMovements).values({
      productId: product.id,
      type: input.type,
      qty: input.qty,
      userId: auth.userId,
      note: input.note ?? null,
    });
  });
  const list = await stockList(db, {});
  const row = list.items.find((i) => i.productId === input.productId);
  if (!row) throw AppError.notFound('Mahsulot topilmadi');
  return row;
}

export async function stockMovements(
  db: Db,
  q: z.output<typeof stockMovementsQuerySchema>,
): Promise<StockMovementList> {
  let productId: number | null = null;
  if (q.productId) {
    const [p] = await db
      .select({ id: s.products.id })
      .from(s.products)
      .where(eq(s.products.publicId, q.productId))
      .limit(1);
    if (!p) throw AppError.notFound('Mahsulot topilmadi');
    productId = p.id;
  }
  const where = productId !== null ? eq(s.stockMovements.productId, productId) : undefined;
  const [rows, [total]] = await Promise.all([
    db
      .select({
        m: s.stockMovements,
        productId: s.products.publicId,
        productName: s.products.nameUz,
        orderNumber: s.orders.number,
        userName: userU.fullName,
      })
      .from(s.stockMovements)
      .innerJoin(s.products, eq(s.products.id, s.stockMovements.productId))
      .leftJoin(s.orders, eq(s.orders.id, s.stockMovements.orderId))
      .leftJoin(userU, eq(userU.id, s.stockMovements.userId))
      .where(where)
      .orderBy(desc(s.stockMovements.createdAt), desc(s.stockMovements.id))
      .limit(q.limit)
      .offset((q.page - 1) * q.limit),
    db.select({ n: count() }).from(s.stockMovements).where(where),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.m.id,
      productId: r.productId,
      productName: r.productName,
      type: r.m.type,
      qty: r.m.qty,
      orderNumber: r.orderNumber,
      userName: r.userName,
      note: r.m.note,
      at: r.m.createdAt.toISOString(),
    })),
    total: total?.n ?? 0,
    page: q.page,
  };
}

/* ------------------------------------------------------------------ B51: yuborilganlar */

const hasProofSql =
  sql<number>`EXISTS (SELECT 1 FROM ${s.orderEvents} WHERE ${s.orderEvents.orderId} = ${s.orders.id} AND ${s.orderEvents.toStatus} = 'DELIVERED' AND (JSON_EXTRACT(${s.orderEvents.meta}, '$.proofPhoto') IS NOT NULL OR JSON_EXTRACT(${s.orderEvents.meta}, '$.signature') IS NOT NULL))`.mapWith(
    Number,
  );

/**
 * Ombordan chiqqan buyurtmalar: eng yangisi tepada (yetkazilgan — yetkazish vaqti bo'yicha,
 * qolganlari — kuryerga berilgan vaqt bo'yicha). Kuryer rasmi, mashina raqami, telefoni bilan.
 */
export async function warehouseSent(
  db: Db,
  q: z.output<typeof warehouseSentQuerySchema>,
): Promise<WarehouseSentList> {
  const where = and(
    inArray(s.orders.status, [...WAREHOUSE_SENT_TAB_STATUSES[q.tab]]),
    isNull(s.orders.deletedAt),
  );
  const order =
    q.tab === 'delivered'
      ? [desc(s.orders.deliveredAt), desc(s.orders.id)]
      : [desc(s.orders.assignedAt), desc(s.orders.id)];
  const [rows, [total]] = await Promise.all([
    db
      .select({
        order: s.orders,
        shopName: s.shops.name,
        packs: packsSql,
        hasProof: hasProofSql,
        courierId: courierU.publicId,
        courierName: courierU.fullName,
        courierPhone: courierU.phone,
        courierVehicle: courierU.vehicle,
        courierAvatar: courierU.avatarUrl,
      })
      .from(s.orders)
      .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
      .leftJoin(courierU, eq(courierU.id, s.orders.courierId))
      .where(where)
      .orderBy(...order)
      .limit(q.limit)
      .offset((q.page - 1) * q.limit),
    db.select({ n: count() }).from(s.orders).where(where),
  ]);
  return {
    items: rows.map((r) => ({
      id: r.order.publicId,
      number: r.order.number,
      status: r.order.status,
      shopName: r.shopName,
      addressText: r.order.addressSnapshot.addressText,
      total: r.order.total,
      totalPacks: r.packs,
      courier:
        r.courierId && r.courierName
          ? {
              id: r.courierId,
              name: r.courierName,
              phone: r.courierPhone,
              vehicle: r.courierVehicle,
              avatarUrl: r.courierAvatar,
            }
          : null,
      assignedAt: r.order.assignedAt?.toISOString() ?? null,
      departedAt: r.order.departedAt?.toISOString() ?? null,
      deliveredAt: r.order.deliveredAt?.toISOString() ?? null,
      hasProof: r.hasProof === 1,
      source: r.order.source,
    })),
    total: total?.n ?? 0,
    page: q.page,
  };
}

/* ------------------------------------------------------------------ rekvizitlar */

const REQUISITES_KEY = 'company_requisites';

export async function companyRequisites(db: Db): Promise<CompanyRequisites> {
  const v = (await readSettings(db, [REQUISITES_KEY])).get(REQUISITES_KEY);
  const parsed = companyRequisitesSchema.safeParse(v);
  return parsed.success ? parsed.data : DEFAULT_COMPANY_REQUISITES;
}

export async function saveCompanyRequisites(
  db: Db,
  value: CompanyRequisites,
): Promise<CompanyRequisites> {
  await db
    .insert(s.settings)
    .values({ key: REQUISITES_KEY, value })
    .onDuplicateKeyUpdate({ set: { value } });
  return value;
}

/* ------------------------------------------------------------------ nakladnoy */

export async function invoiceData(
  db: Db,
  auth: AuthContext,
  publicId: string,
  opts: { bonus?: boolean } = {},
): Promise<InvoiceData> {
  const adminGate = await requireAdminConfirmation(db);
  // B44: kuryer — faqat o'ziga biriktirilgan, agent — faqat o'z buyurtmasi nakladnoyi.
  const statusCond =
    auth.role === 'WAREHOUSE'
      ? // B51: yuborilganlar tarixidan ham (nakladnoy arxivi).
        inArray(s.orders.status, warehouseInvoiceStatuses(adminGate))
      : auth.role === 'COURIER'
        ? eq(s.orders.courierId, auth.userId)
        : auth.role === 'AGENT'
          ? eq(s.orders.agentId, auth.userId)
          : undefined;
  const [row] = await db
    .select({ order: s.orders, shop: s.shops, agentName: userU.fullName })
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .leftJoin(userU, eq(userU.id, s.orders.agentId))
    .where(and(eq(s.orders.publicId, publicId), isNull(s.orders.deletedAt), statusCond))
    .limit(1);
  if (!row) throw AppError.notFound('Buyurtma topilmadi');
  const [items, requisites] = await Promise.all([
    db
      .select()
      .from(s.orderItems)
      .where(eq(s.orderItems.orderId, row.order.id))
      .orderBy(asc(s.orderItems.id)),
    companyRequisites(db),
  ]);
  const o = row.order;
  // B89: bonus asosiy nakladnoyga kirmaydi — alohida bonus nakladnoyida.
  const wanted = items.filter((i) => i.isBonus === (opts.bonus ?? false));
  if (opts.bonus && wanted.length === 0) throw AppError.notFound("Bu buyurtmada bonus yo'q");
  // B91: bonus qiymati — shu buyurtmadagi pullik qatorning bir blok narxi bo'yicha.
  const paidPrice = new Map(
    items.filter((i) => !i.isBonus).map((i) => [i.productId, i.unitPrice] as const),
  );
  const priceOf = (i: (typeof items)[number]) =>
    i.isBonus ? (paidPrice.get(i.productId) ?? 0) : i.unitPrice;
  const totalOf = (i: (typeof items)[number]) =>
    i.isBonus ? i.qtyPacks * priceOf(i) : i.lineTotal;
  const bonusValue = wanted.reduce((a, i) => a + totalOf(i), 0);
  return {
    ...(opts.bonus ? { bonus: true } : {}),
    number: o.number,
    invoiceNo: o.invoiceNo,
    createdAt: o.createdAt,
    requisites,
    shopName: row.shop.name,
    ownerName: row.shop.ownerFullName,
    ownerPhone: row.shop.ownerPhone,
    address: o.addressSnapshot.addressText,
    agentName: row.agentName,
    deliveryDate: o.deliveryDate,
    deliverySlot: o.deliverySlot,
    paymentMethod: o.paymentMethod,
    comment: o.comment,
    lines: wanted.map((i) => ({
      name: i.productSnapshot.nameUz,
      volumeMl: i.productSnapshot.volumeMl,
      measureUnit: i.productSnapshot.measureUnit ?? 'ml',
      packSize: i.packSize,
      qtyPacks: i.qtyPacks,
      qtyLoose: i.qtyLoose,
      unitPrice: priceOf(i),
      lineTotal: totalOf(i),
    })),
    subtotal: opts.bonus ? bonusValue : o.subtotal,
    discount: opts.bonus ? 0 : o.discount,
    total: opts.bonus ? 0 : o.total,
  };
}
