import {
  B10_SETTING_DEFAULTS,
  ErrorCode,
  bonusEnabled,
  computeBonus,
  computeDiscount,
  parseDiscountRule,
  type DiscountResult,
  type DiscountRule,
  parseBonusRule,
  type BonusRule,
  FINAL_STATUSES,
  OFFLINE_ORDER_MAX_AGE_H,
  OFFLINE_PRICE_POLICIES,
  ACTIVE_ORDER_STATUSES,
  STOCK_HELD_STATUSES,
  V2_SETTING_DEFAULTS,
  stockEffect,
  allowedTransitions,
  assertTransition,
  distanceMeters,
  formatMoney,
  formatOrderNumber,
  isDeliveryDayAllowed,
  lineTotalOf,
  orderTotals,
  splitUnits,
  totalUnits,
  requiresReason,
  tashkentDate,
  toIsoDay,
  transitionSteps,
  type AgentConfig,
  type DeliveryProof,
  type PrepaidInput,
  restToPay,
  type OrderDetail,
  type OrderEvent,
  type OrderStatus,
  type OrderSummary,
  type OfflinePricePolicy,
  isLedgerDayAllowed,
  LEDGER_IMPORT_ROLES,
  LEDGER_IMPORT_STATUS,
  ledgerImportSteps,
  type ledgerOrderCreateSchema,
  type orderCreateSchema,
  type orderTransitionSchema,
  type orderUpdateSchema,
} from '@barff/shared';
import { and, asc, desc, eq, inArray, isNull, notInArray, sql, sum, type SQL } from 'drizzle-orm';
import { applyToOrder, creditBlockReason } from '../finance/common';
import { alias } from 'drizzle-orm/mysql-core';
import type { z } from 'zod';
import type { Db, DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import type { ProductSnapshot } from '../../db/schema';
import { AppError } from '../../lib/errors';
import { imageUrl } from '../../lib/files';
import { scopedOrders, shopScope } from '../../lib/scope';
import { ulid } from '../../lib/ulid';
import { pruneEmptyTrip } from '../dispatch/trips';
import type { AuthContext } from '../../plugins/auth';
import { logActivity } from '../activity/log';
import { eventsForTransition, notifyOrder } from '../notify/hub';
import { agentCanSeeAllShops } from '../catalog/service';
import {
  afterCourierStep,
  applyDeliveredQuantities,
  courierConfig,
  courierStep,
  type CourierFiles,
} from '../courier/step';
import { warehouseStep } from './pick';
import { applyStockEffect, orderStockLines } from './stock';
import {
  assertRescheduleDate,
  canRescheduleRole,
  failureOf,
  refundOrderPayments,
  rescheduledDayOf,
} from './failed';

/**
 * Buyurtmalar (docs/13 §5, §8, §9, §11; B10). Holat o'zgarishi faqat order-machine orqali
 * (`assertTransition` + `transitionSteps`), har bir o'tish `order_events` ga yoziladi.
 */

type OrderCreateInput = z.output<typeof orderCreateSchema>;
type LedgerOrderCreateInput = z.output<typeof ledgerOrderCreateSchema>;
/** B71: daftardagi savdoda yetkazish oralig'i yo'q. */
const LEDGER_SLOT = '00:00-23:59';
type OrderUpdateInput = z.output<typeof orderUpdateSchema>;
type OrderTransitionInput = z.output<typeof orderTransitionSchema>;
type OrderRow = typeof s.orders.$inferSelect;
type ShopRow = typeof s.shops.$inferSelect;

const unprocessable = (code: ErrorCode, message: string, details?: unknown) =>
  new AppError(422, code, message, details);

/* ------------------------------------------------------------------ sozlamalar */

export async function readSettings(db: DbExecutor, keys: string[]): Promise<Map<string, unknown>> {
  const rows = await db
    .select({ key: s.settings.key, value: s.settings.value })
    .from(s.settings)
    .where(inArray(s.settings.key, keys));
  return new Map(rows.map((r) => [r.key, r.value]));
}

const strArray = (v: unknown, fallback: string[]): string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string') ? v : fallback;

export async function agentConfig(db: DbExecutor): Promise<AgentConfig> {
  const m = await readSettings(db, [
    'delivery_slots',
    'order_cutoff_time',
    'working_days',
    'min_order_amount',
    'receipt_enabled_agent',
    'receipt_footer_text',
    'receipt_default_width',
    'offline_price_policy',
    'order_comment_chips',
    'bonus_rule',
    'discount_rule',
  ]);
  const cutoff = m.get('order_cutoff_time');
  const days = m.get('working_days');
  const min = m.get('min_order_amount');
  const policy = m.get('offline_price_policy');
  const footer = m.get('receipt_footer_text');
  return {
    deliverySlots: strArray(m.get('delivery_slots'), ['09:00-12:00', '12:00-15:00', '15:00-18:00']),
    orderCutoffTime: typeof cutoff === 'string' && /^\d{2}:\d{2}$/.test(cutoff) ? cutoff : '17:00',
    workingDays:
      Array.isArray(days) && days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)
        ? (days as number[])
        : [1, 2, 3, 4, 5, 6],
    minOrderAmount: typeof min === 'number' && Number.isInteger(min) && min > 0 ? min : null,
    receiptEnabled:
      typeof m.get('receipt_enabled_agent') === 'boolean'
        ? (m.get('receipt_enabled_agent') as boolean)
        : V2_SETTING_DEFAULTS.receipt_enabled_agent,
    receiptFooterText:
      typeof footer === 'string' ? footer : V2_SETTING_DEFAULTS.receipt_footer_text,
    receiptWidth: m.get('receipt_default_width') === 80 ? 80 : 58,
    offlinePricePolicy:
      OFFLINE_PRICE_POLICIES.find((p) => p === policy) ?? B10_SETTING_DEFAULTS.offline_price_policy,
    commentChips: strArray(m.get('order_comment_chips'), [
      ...B10_SETTING_DEFAULTS.order_comment_chips,
    ]),
    bonus: parseBonusRule(m.get('bonus_rule')),
    discount: parseDiscountRule(m.get('discount_rule')),
  };
}

/** B76: buyurtma chegirmasi (pullik qatorlar bo'yicha). */
function discountOf(rule: DiscountRule, lines: Line[]): DiscountResult {
  return computeDiscount(
    lines.map((l) => ({
      productId: l.product.publicId,
      qtyPacks: l.qtyPacks,
      lineTotal: lineTotalOf(l.qtyPacks, l.qtyLoose, l.unitPrice, l.product.packSize),
    })),
    rule,
  );
}

function discountMeta(d: DiscountResult): Record<string, unknown> {
  return d.total > 0 ? { discount: d } : {};
}

/**
 * B75: bonus qatorlari (narxi 0). Admin ruxsati (`rule.enabled`) va so'ralgan bo'lsa (`apply`).
 * Miqdorni faqat server hisoblaydi.
 */
function bonusRows(
  rule: BonusRule,
  apply: boolean,
  orderId: number,
  lines: Line[],
  pick?: string,
): (typeof s.orderItems.$inferInsert)[] {
  if (!apply || !bonusEnabled(rule)) return [];
  const byId = new Map(lines.map((l) => [l.product.publicId, l]));
  // B81: `order` usulida — jami bloklar bo'yicha bitta qator (tanlangan yoki eng ko'p olingan).
  return computeBonus(
    lines.map((l) => ({ productId: l.product.publicId, qtyPacks: l.qtyPacks })),
    rule,
    pick,
  ).flatMap((b) => {
    const l = byId.get(b.productId);
    if (!l) return [];
    return [
      {
        orderId,
        productId: l.product.id,
        productSnapshot: snapshotOf(l.product),
        qtyPacks: b.packs,
        qtyLoose: 0,
        packSize: l.product.packSize,
        unitPrice: 0,
        lineTotal: 0,
        isBonus: true,
      },
    ];
  });
}

function snapshotOf(p: PricedProduct): ProductSnapshot {
  return {
    slug: p.slug,
    nameUz: p.nameUz,
    nameRu: p.nameRu,
    volumeMl: p.volumeMl,
    measureUnit: p.measureUnit,
    imageUrl: p.imageUrl,
  };
}

export async function requireAdminConfirmation(db: DbExecutor): Promise<boolean> {
  const m = await readSettings(db, ['require_admin_confirmation']);
  const v = m.get('require_admin_confirmation');
  return typeof v === 'boolean' ? v : V2_SETTING_DEFAULTS.require_admin_confirmation;
}

/* ------------------------------------------------------------------ magazin va narx */

/** Buyurtma uchun magazin: diler — faqat faol va ko'rinadigan. */
async function resolveShop(
  db: DbExecutor,
  auth: AuthContext,
  ref: { shopId?: string | undefined; shopClientId?: string | undefined },
): Promise<ShopRow> {
  const by = ref.shopId
    ? eq(s.shops.publicId, ref.shopId)
    : eq(s.shops.clientId, ref.shopClientId ?? '');
  const [shop] = await db
    .select()
    .from(s.shops)
    .where(
      and(
        by,
        isNull(s.shops.deletedAt),
        shopScope(auth, await agentCanSeeAllShops(db)),
        auth.role === 'AGENT' ? eq(s.shops.status, 'ACTIVE') : undefined,
      ),
    )
    .limit(1);
  if (!shop) {
    throw new AppError(404, ErrorCode.NOT_FOUND, 'Magazin topilmadi', {
      shopId: ref.shopId ?? null,
      shopClientId: ref.shopClientId ?? null,
    });
  }
  return shop;
}

interface PricedProduct {
  id: number;
  publicId: string;
  slug: string;
  nameUz: string;
  nameRu: string;
  volumeMl: number;
  measureUnit: 'ml' | 'g';
  packSize: number;
  imageUrl: string;
  packPrice: number;
}

async function pricedProducts(
  db: DbExecutor,
  priceListId: number,
  publicIds: string[],
): Promise<Map<string, PricedProduct>> {
  const rows = await db
    .select({
      id: s.products.id,
      publicId: s.products.publicId,
      slug: s.products.slug,
      nameUz: s.products.nameUz,
      nameRu: s.products.nameRu,
      volumeMl: s.products.volumeMl,
      measureUnit: s.products.measureUnit,
      packSize: s.products.packSize,
      imageUrl: s.products.imageUrl,
      packPrice: s.priceListItems.packPrice,
    })
    .from(s.products)
    .innerJoin(
      s.priceListItems,
      and(
        eq(s.priceListItems.productId, s.products.id),
        eq(s.priceListItems.priceListId, priceListId),
      ),
    )
    .where(
      and(
        inArray(s.products.publicId, publicIds),
        eq(s.products.isActive, true),
        isNull(s.products.deletedAt),
      ),
    );
  return new Map(rows.map((r) => [r.publicId, r]));
}

/** Narx farqi uchun ruxsat (keshdagi narx muzlatilganda): joriy narxdan ±20%. */
const MAX_FROZEN_PRICE_DRIFT = 0.2;

interface Line {
  product: PricedProduct;
  /** Butun blok va ortiqcha dona (normallashtirilgan: loose < packSize). */
  qtyPacks: number;
  qtyLoose: number;
  unitPrice: number;
  expected: number | undefined;
}

function priceLines(
  items: OrderCreateInput['items'],
  products: Map<string, PricedProduct>,
  policy: OfflinePricePolicy,
  offline: boolean,
): { lines: Line[]; priceChanges: { productId: string; expected: number; actual: number }[] } {
  const missing = items.filter((i) => !products.has(i.productId)).map((i) => i.productId);
  if (missing.length > 0) {
    throw unprocessable(
      ErrorCode.PRODUCT_UNAVAILABLE,
      'Ba’zi mahsulotlar endi sotilmaydi yoki narxi yo‘q',
      { productIds: missing },
    );
  }
  const lines: Line[] = [];
  const priceChanges: { productId: string; expected: number; actual: number }[] = [];
  for (const item of items) {
    const product = products.get(item.productId);
    if (!product) continue;
    let unitPrice = product.packPrice;
    const expected = item.expectedUnitPrice;
    if (
      policy === 'cached' &&
      offline &&
      expected !== undefined &&
      expected > 0 &&
      Math.abs(expected - product.packPrice) <= product.packPrice * MAX_FROZEN_PRICE_DRIFT
    ) {
      unitPrice = expected;
    }
    if (expected !== undefined && expected !== unitPrice) {
      priceChanges.push({ productId: product.publicId, expected, actual: unitPrice });
    }
    const { packs, loose } = splitUnits(
      totalUnits(item.qtyPacks, item.qtyLoose, product.packSize),
      product.packSize,
    );
    lines.push({ product, qtyPacks: packs, qtyLoose: loose, unitPrice, expected });
  }
  return { lines, priceChanges };
}

async function minOrderAmount(db: DbExecutor, shop: ShopRow): Promise<number | null> {
  if (shop.minOrderAmount !== null && shop.minOrderAmount > 0) return shop.minOrderAmount;
  return (await agentConfig(db)).minOrderAmount;
}

/** Yetkazilmagan qarzga buyurtmalar summasi (limit hisobida). */
export async function pendingCredit(
  db: DbExecutor,
  shopId: number,
  exceptOrderId?: number,
): Promise<number> {
  const [row] = await db
    // B40: oldindan to'langan qismi qarz emas.
    .select({ total: sum(sql`GREATEST(${s.orders.total} - ${s.orders.paidAmount}, 0)`) })
    .from(s.orders)
    .where(
      and(
        eq(s.orders.shopId, shopId),
        eq(s.orders.paymentMethod, 'CREDIT'),
        notInArray(s.orders.status, [...FINAL_STATUSES]),
        isNull(s.orders.deletedAt),
        exceptOrderId === undefined ? undefined : sql`${s.orders.id} <> ${exceptOrderId}`,
      ),
    );
  return Number(row?.total ?? 0);
}

async function checkBusinessRules(
  db: DbExecutor,
  shop: ShopRow,
  total: number,
  paymentMethod: string,
  exceptOrderId?: number,
  /** B40: oldindan to'langan — qarz limitiga faqat qolgani tushadi. */
  paid = 0,
  /** B76: minimal summa chegirmagacha bo'lgan summaga qaraladi. */
  subtotal = total,
): Promise<void> {
  const min = await minOrderAmount(db, shop);
  if (min !== null && subtotal < min) {
    throw unprocessable(
      ErrorCode.ORDER_BELOW_MINIMUM,
      `Minimal buyurtma summasi — ${formatMoney(min)}`,
      { minOrderAmount: min, total: subtotal },
    );
  }
  if (paymentMethod === 'CREDIT') {
    const blocked = await creditBlockReason(db, shop);
    if (blocked) throw unprocessable(ErrorCode.CREDIT_BLOCKED, blocked, {});
    const debt = shop.balance < 0 ? -shop.balance : 0;
    const pending = await pendingCredit(db, shop.id, exceptOrderId);
    const available = Math.max(0, shop.creditLimit - debt - pending);
    if (restToPay(total, paid) > available) {
      throw unprocessable(ErrorCode.CREDIT_LIMIT_EXCEEDED, 'Qarz limiti yetmaydi', {
        creditLimit: shop.creditLimit,
        debt,
        pending,
        available,
      });
    }
  }
}

function checkDelivery(
  cfg: AgentConfig,
  date: string,
  slot: string,
  now: Date,
  takenAt: Date,
): void {
  if (!cfg.deliverySlots.includes(slot) || !isDeliveryDayAllowed(date, now, cfg, takenAt)) {
    throw unprocessable(
      ErrorCode.DELIVERY_DATE_UNAVAILABLE,
      'Yetkazish sanasi yoki vaqti mavjud emas',
      {
        deliveryDate: date,
        deliverySlot: slot,
      },
    );
  }
}

/** Offline vaqt: 72 soatdan eski yoki kelajakdagi (soat noto'g'ri) — e'tiborga olinmaydi. */
function offlineTakenAt(raw: string | undefined, now: Date): Date | null {
  if (!raw) return null;
  const t = new Date(raw);
  const age = now.getTime() - t.getTime();
  if (Number.isNaN(t.getTime()) || age < -5 * 60_000 || age > OFFLINE_ORDER_MAX_AGE_H * 3_600_000) {
    return null;
  }
  return t;
}

/* ------------------------------------------------------------------ raqam */

async function nextOrderNumber(tx: DbExecutor, now: Date): Promise<string> {
  const today = tashkentDate(now);
  const day = toIsoDay(today);
  await tx
    .insert(s.orderCounters)
    .values({ day, seq: 1 })
    .onDuplicateKeyUpdate({ set: { seq: sql`${s.orderCounters.seq} + 1` } });
  const [row] = await tx
    .select({ seq: s.orderCounters.seq })
    .from(s.orderCounters)
    .where(eq(s.orderCounters.day, day))
    .limit(1);
  return formatOrderNumber(today, row?.seq ?? 1);
}

/** B77: nakladnoy tartib raqami — umumiy, 1 dan boshlab, qatorni bloklab (tranzaksiya ichida). */
export async function nextInvoiceNo(tx: DbExecutor): Promise<number> {
  await tx
    .insert(s.docCounters)
    .values({ name: 'invoice', seq: 1 })
    .onDuplicateKeyUpdate({ set: { seq: sql`${s.docCounters.seq} + 1` } });
  const [row] = await tx
    .select({ seq: s.docCounters.seq })
    .from(s.docCounters)
    .where(eq(s.docCounters.name, 'invoice'))
    .limit(1);
  return row?.seq ?? 1;
}

function isDuplicateKey(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } };
  return err.code === 'ER_DUP_ENTRY' || err.cause?.code === 'ER_DUP_ENTRY';
}

/* ------------------------------------------------------------------ yaratish */

async function findByClientId(db: DbExecutor, clientId: string): Promise<OrderRow | undefined> {
  const [row] = await db.select().from(s.orders).where(eq(s.orders.clientId, clientId)).limit(1);
  return row;
}

export async function createOrder(
  db: Db,
  auth: AuthContext,
  input: OrderCreateInput,
  now = new Date(),
): Promise<{ order: OrderDetail; created: boolean }> {
  // Idempotentlik: ikki marta yuborilsa (outbox, ikki bosish) — o'sha buyurtma.
  const existing = await findByClientId(db, input.clientId);
  if (existing) {
    if (existing.createdBy !== auth.userId) throw AppError.conflict('clientId band');
    return { order: await getOrder(db, auth, existing.publicId), created: false };
  }

  const shop = await resolveShop(db, auth, input);
  const [cfg, gate] = await Promise.all([agentConfig(db), requireAdminConfirmation(db)]);
  const takenAt = offlineTakenAt(input.offlineCreatedAt, now);
  checkDelivery(cfg, input.deliveryDate, input.deliverySlot, now, takenAt ?? now);

  const products = await pricedProducts(
    db,
    shop.priceListId,
    input.items.map((i) => i.productId),
  );
  const { lines, priceChanges } = priceLines(
    input.items,
    products,
    cfg.offlinePricePolicy,
    takenAt !== null,
  );
  const totals = orderTotals(
    lines.map((l) => ({
      qtyPacks: l.qtyPacks,
      qtyLoose: l.qtyLoose,
      packSize: l.product.packSize,
      unitPrice: l.unitPrice,
    })),
  );
  // B76: chegirma (admin yoqqan bo'lsa) — `total` = summa − chegirma.
  const disc = discountOf(cfg.discount, lines);
  const payable = totals.total - disc.total;
  const prepaid = input.prepaid ?? null;
  if (prepaid && prepaid.amount > payable) {
    throw AppError.badRequest(`Olingan summa buyurtmadan ko'p (${formatMoney(payable)})`, {
      total: payable,
    });
  }
  await checkBusinessRules(
    db,
    shop,
    payable,
    input.paymentMethod,
    undefined,
    prepaid?.amount ?? 0,
    totals.total,
  );

  const gps =
    input.createdLat !== undefined && input.createdLng !== undefined
      ? { lat: input.createdLat, lng: input.createdLng }
      : null;
  const distance =
    gps && shop.lat !== null && shop.lng !== null
      ? Math.round(distanceMeters(gps, { lat: shop.lat, lng: shop.lng }))
      : null;
  const farSetting = (await readSettings(db, ['order_far_from_shop_m'])).get(
    'order_far_from_shop_m',
  );
  const farLimit =
    typeof farSetting === 'number' ? farSetting : V2_SETTING_DEFAULTS.order_far_from_shop_m;

  const publicId = ulid(now.getTime());
  try {
    await db.transaction(async (tx) => {
      const number = await nextOrderNumber(tx, now);
      const invoiceNo = await nextInvoiceNo(tx);
      const [res] = await tx.insert(s.orders).values({
        publicId,
        number,
        invoiceNo,
        clientId: input.clientId,
        shopId: shop.id,
        agentId: auth.role === 'AGENT' ? auth.userId : null,
        source: auth.role === 'AGENT' ? 'AGENT' : 'ADMIN',
        createdLat: gps ? Number(gps.lat.toFixed(6)) : null,
        createdLng: gps ? Number(gps.lng.toFixed(6)) : null,
        createdDistanceM: distance,
        offlineCreatedAt: takenAt,
        createdBy: auth.userId,
        status: 'NEW',
        addressSnapshot: {
          label: shop.name,
          addressText: shop.addressText,
          landmark: shop.landmark,
          lat: shop.lat ?? 0,
          lng: shop.lng ?? 0,
          contactName: shop.ownerFullName,
          contactPhone: shop.ownerPhone,
        },
        deliveryDate: input.deliveryDate,
        deliverySlot: input.deliverySlot,
        paymentMethod: input.paymentMethod,
        subtotal: totals.total,
        discount: disc.total,
        total: payable,
        comment: input.comment ?? null,
      });
      const orderId = res.insertId;
      await tx.insert(s.orderItems).values(
        lines.map((l) => ({
          orderId,
          productId: l.product.id,
          productSnapshot: {
            slug: l.product.slug,
            nameUz: l.product.nameUz,
            nameRu: l.product.nameRu,
            volumeMl: l.product.volumeMl,
            measureUnit: l.product.measureUnit,
            imageUrl: l.product.imageUrl,
          },
          qtyPacks: l.qtyPacks,
          qtyLoose: l.qtyLoose,
          packSize: l.product.packSize,
          unitPrice: l.unitPrice,
          lineTotal: lineTotalOf(l.qtyPacks, l.qtyLoose, l.unitPrice, l.product.packSize),
        })),
      );
      const bonus = bonusRows(
        cfg.bonus,
        auth.role === 'AGENT' && input.applyBonus === true,
        orderId,
        lines,
        input.bonusProductId,
      );
      if (bonus.length > 0) await tx.insert(s.orderItems).values(bonus);
      await tx.insert(s.orderEvents).values({
        orderId,
        fromStatus: null,
        toStatus: 'NEW',
        actorId: auth.userId,
        actorRole: auth.role,
        lat: gps ? Number(gps.lat.toFixed(6)) : null,
        lng: gps ? Number(gps.lng.toFixed(6)) : null,
        meta: {
          ...(priceChanges.length > 0 ? { priceChanges } : {}),
          ...(takenAt ? { offline: true, offlineCreatedAt: takenAt.toISOString() } : {}),
          // "Magazindan uzoqda" — faqat admin ko'radi (docs/13 §5.5).
          ...(distance !== null ? { distanceM: distance, farFromShop: distance > farLimit } : {}),
          ...(prepaid ? { prepaid: { method: prepaid.method, amount: prepaid.amount } } : {}),
          ...discountMeta(disc),
          ...(bonus.length > 0 ? { bonusPacks: bonus.reduce((a, b) => a + b.qtyPacks, 0) } : {}),
        },
      });
      await tx.update(s.shops).set({ lastOrderAt: now }).where(eq(s.shops.id, shop.id));
      if (prepaid) await recordPrepaid(tx, auth, { orderId, shopId: shop.id, number }, prepaid);
      await logActivity(tx, auth, {
        action: 'ORDER_CREATED',
        entity: 'order',
        entityId: publicId,
        summary: `${shop.name} — ${number} (${formatMoney(payable, false)})`,
        amount: payable,
        lat: gps?.lat ?? null,
        lng: gps?.lng ?? null,
      });
      // Bildirishnomalar (B16): admin — yangi buyurtma; tasdiq majburiy bo'lmasa ombor ham.
      await notifyOrder(tx, 'ORDER_NEW', orderId, { actorId: auth.userId, gate });
      if (!gate) await notifyOrder(tx, 'WAREHOUSE_TASK', orderId, { actorId: auth.userId, gate });
    });
  } catch (e) {
    // Bir vaqtda ikki so'rov (ikki marta bosish) — ikkinchisi unique'ga uriladi.
    if (isDuplicateKey(e)) {
      const again = await findByClientId(db, input.clientId);
      if (again?.createdBy === auth.userId) {
        return { order: await getOrder(db, auth, again.publicId), created: false };
      }
    }
    throw e;
  }
  return { order: await getOrder(db, auth, publicId), created: true };
}

/* ------------------------------------------------------------------ B71: daftardan */

/** Qog'ozdagi sana → o'sha kun Toshkent vaqti bilan 12:00 (UTC 07:00). */
function ledgerMoment(day: string): Date {
  return new Date(`${day}T12:00:00+05:00`);
}

/**
 * B71: daftardagi eski savdoni kiritish (faqat AGENT). Oddiy buyurtmadek yoziladi (tarkib,
 * narx — joriy prays, qarz jurnali, to'lov taqsimoti), lekin darhol `DELIVERED`
 * (`ledgerImportSteps`), `source = LEDGER`. Ombor, kuryer, qoldiq, kassa, xodim naqdi,
 * qarz limiti va minimal summa — ta'sir qilmaydi. Barcha vaqtlar — qog'ozdagi sana.
 */
export async function createLedgerOrder(
  db: Db,
  auth: AuthContext,
  input: LedgerOrderCreateInput,
  now = new Date(),
  ip = '',
): Promise<{ order: OrderDetail; created: boolean }> {
  if (!LEDGER_IMPORT_ROLES.includes(auth.role)) throw AppError.forbidden();
  const existing = await findByClientId(db, input.clientId);
  if (existing) {
    if (existing.createdBy !== auth.userId) throw AppError.conflict('clientId band');
    return { order: await getOrder(db, auth, existing.publicId), created: false };
  }
  if (!isLedgerDayAllowed(input.soldOn, now)) {
    throw AppError.badRequest('Sana noto‘g‘ri: bugundan keyin yoki juda eski bo‘lmasin', {
      soldOn: input.soldOn,
    });
  }
  const shop = await resolveShop(db, auth, input);
  const [products, cfg] = await Promise.all([
    pricedProducts(
      db,
      shop.priceListId,
      input.items.map((i) => i.productId),
    ),
    agentConfig(db),
  ]);
  const { lines } = priceLines(input.items, products, 'current', false);
  const { total } = orderTotals(
    lines.map((l) => ({
      qtyPacks: l.qtyPacks,
      qtyLoose: l.qtyLoose,
      packSize: l.product.packSize,
      unitPrice: l.unitPrice,
    })),
  );
  const prepaid = input.prepaid ?? null;
  if (prepaid && prepaid.amount > total) {
    throw AppError.badRequest(`Olingan summa buyurtmadan ko'p (${formatMoney(total)})`, { total });
  }
  // To'lov: olingan summa berilsa — shu qadar (qolgani qarz, B83); berilmasa naqd/karta — to'liq,
  // qarz — hech narsa olinmagan.
  const payment: PrepaidInput | null =
    prepaid ??
    (input.paymentMethod === 'CREDIT'
      ? null
      : { method: input.paymentMethod === 'CASH' ? 'CASH' : 'CARD', amount: total });
  const paid = payment?.amount ?? 0;
  const paymentMethod = paid < total ? 'CREDIT' : input.paymentMethod;
  const at = ledgerMoment(input.soldOn);
  const publicId = ulid(now.getTime());
  try {
    await db.transaction(async (tx) => {
      const number = await nextOrderNumber(tx, at);
      const invoiceNo = await nextInvoiceNo(tx);
      const [res] = await tx.insert(s.orders).values({
        publicId,
        number,
        invoiceNo,
        clientId: input.clientId,
        shopId: shop.id,
        agentId: auth.userId,
        source: 'LEDGER',
        createdBy: auth.userId,
        status: LEDGER_IMPORT_STATUS,
        addressSnapshot: {
          label: shop.name,
          addressText: shop.addressText,
          landmark: shop.landmark,
          lat: shop.lat ?? 0,
          lng: shop.lng ?? 0,
          contactName: shop.ownerFullName,
          contactPhone: shop.ownerPhone,
        },
        deliveryDate: input.soldOn,
        deliverySlot: LEDGER_SLOT,
        paymentMethod,
        paymentStatus: paid >= total ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
        subtotal: total,
        total,
        paidAmount: paid,
        comment: input.comment ?? null,
        confirmedAt: at,
        deliveredAt: at,
        createdAt: at,
      });
      const orderId = res.insertId;
      await tx.insert(s.orderItems).values(
        lines.map((l) => ({
          orderId,
          productId: l.product.id,
          productSnapshot: {
            slug: l.product.slug,
            nameUz: l.product.nameUz,
            nameRu: l.product.nameRu,
            volumeMl: l.product.volumeMl,
            measureUnit: l.product.measureUnit,
            imageUrl: l.product.imageUrl,
          },
          qtyPacks: l.qtyPacks,
          qtyLoose: l.qtyLoose,
          packSize: l.product.packSize,
          unitPrice: l.unitPrice,
          lineTotal: lineTotalOf(l.qtyPacks, l.qtyLoose, l.unitPrice, l.product.packSize),
        })),
      );
      // B96: bonus — oddiy buyurtmadagidek (admin ruxsati + agent so'rovi), narxi 0.
      const bonus = bonusRows(
        cfg.bonus,
        input.applyBonus === true,
        orderId,
        lines,
        input.bonusProductId,
      );
      if (bonus.length > 0) await tx.insert(s.orderItems).values(bonus);
      const meta = {
        ledger: true,
        soldOn: input.soldOn,
        ...(bonus.length > 0 ? { bonusPacks: bonus.reduce((a, b) => a + b.qtyPacks, 0) } : {}),
      };
      await tx.insert(s.orderEvents).values([
        {
          orderId,
          fromStatus: null,
          toStatus: 'NEW',
          actorId: auth.userId,
          actorRole: auth.role,
          meta,
          createdAt: at,
        },
        ...ledgerImportSteps().map((step) => ({
          orderId,
          fromStatus: step.from,
          toStatus: step.to,
          actorId: auth.userId,
          actorRole: auth.role,
          note: 'Daftardan kiritildi',
          meta: payment ? { ...meta, paid: payment } : meta,
          createdAt: at,
        })),
      ]);
      // Qarz jurnali — kuryer topshirgandagidek: summa qarzga, olingani — to'lov.
      await tx.insert(s.ledgerEntries).values({
        shopId: shop.id,
        orderId,
        type: 'ORDER_DEBIT',
        amount: -total,
        note: `${number}: daftardan (${input.soldOn})`,
        createdBy: auth.userId,
        createdAt: at,
      });
      if (payment && paid > 0) {
        const [pay] = await tx.insert(s.ledgerEntries).values({
          shopId: shop.id,
          orderId,
          type: payment.method === 'CASH' ? 'PAYMENT_CASH' : 'PAYMENT_TRANSFER',
          amount: paid,
          note: `${number}: daftardan (${payment.method === 'CASH' ? 'naqd' : 'karta'})`,
          createdBy: auth.userId,
          createdAt: at,
        });
        await tx
          .insert(s.paymentAllocations)
          .values({ ledgerEntryId: pay.insertId, orderId, amount: paid });
      }
      await tx
        .update(s.shops)
        .set({
          balance: sql`${s.shops.balance} + ${paid - total}`,
          lastOrderAt: sql`GREATEST(COALESCE(${s.shops.lastOrderAt}, ${at}), ${at})`,
        })
        .where(eq(s.shops.id, shop.id));
      await logActivity(tx, auth, {
        action: 'ORDER_CREATED',
        entity: 'order',
        entityId: publicId,
        summary: `${shop.name} — ${number} (daftardan, ${input.soldOn})`,
        amount: total,
      });
      await tx.insert(s.auditLogs).values({
        userId: auth.userId,
        action: 'order.ledger_import',
        entity: 'order',
        entityId: publicId,
        before: null,
        after: { soldOn: input.soldOn, total, paid, paymentMethod },
        ip: ip.slice(0, 45) || null,
      });
    });
  } catch (e) {
    if (isDuplicateKey(e)) {
      const again = await findByClientId(db, input.clientId);
      if (again?.createdBy === auth.userId) {
        return { order: await getOrder(db, auth, again.publicId), created: false };
      }
    }
    throw e;
  }
  return { order: await getOrder(db, auth, publicId), created: true };
}

/* ------------------------------------------------------------------ o'qish */

const actor = alias(s.users, 'actor');
const agentUser = alias(s.users, 'agent_user');
const courierUser = alias(s.users, 'courier_user');

export async function findOrder(
  db: DbExecutor,
  auth: AuthContext,
  publicId: string,
): Promise<OrderRow> {
  const [row] = await db
    .select()
    .from(s.orders)
    .where(scopedOrders(auth, eq(s.orders.publicId, publicId), isNull(s.orders.deletedAt)))
    .limit(1);
  if (!row) throw AppError.notFound('Buyurtma topilmadi');
  return row;
}

/** Diler — o'z buyurtmasini faqat NEW da; ADMIN/MANAGER — istalgan faol buyurtmani (docs/00 §5). */
export function canEditOrder(order: OrderRow, auth: AuthContext): boolean {
  if (auth.role === 'ADMIN' || auth.role === 'MANAGER') {
    return ACTIVE_ORDER_STATUSES.includes(order.status);
  }
  return order.status === 'NEW' && auth.role === 'AGENT' && order.agentId === auth.userId;
}

/**
 * B40: agent buyurtma olayotganda olgan pul — jurnal (naqd / karta), buyurtmaga taqsimot,
 * magazin balansi. Kassaga hali tushmagan (agent topshiradi) — `cashAccountId` yo'q.
 */
async function recordPrepaid(
  tx: DbExecutor,
  auth: AuthContext,
  order: { orderId: number; shopId: number; number: string },
  prepaid: PrepaidInput,
): Promise<void> {
  const [pay] = await tx.insert(s.ledgerEntries).values({
    shopId: order.shopId,
    orderId: order.orderId,
    type: prepaid.method === 'CASH' ? 'PAYMENT_CASH' : 'PAYMENT_TRANSFER',
    amount: prepaid.amount,
    note: `${order.number}: ${prepaid.method === 'CASH' ? 'agentga naqd' : 'karta'} (buyurtmada)`,
    createdBy: auth.userId,
  });
  await tx
    .insert(s.paymentAllocations)
    .values({ ledgerEntryId: pay.insertId, orderId: order.orderId, amount: prepaid.amount });
  await applyToOrder(tx, order.orderId, prepaid.amount);
  await tx
    .update(s.shops)
    .set({ balance: sql`${s.shops.balance} + ${prepaid.amount}` })
    .where(eq(s.shops.id, order.shopId));
}

/** B39: oxirgi DELIVERED hodisasidagi yuk rasmi / imzo kalitlari → URL. */
export function deliveryProofOf(
  events: readonly { toStatus: string; meta: Record<string, unknown> | null; createdAt: Date }[],
): DeliveryProof | null {
  const ev = events.findLast((e) => e.toStatus === 'DELIVERED');
  if (!ev?.meta) return null;
  const str = (v: unknown) => (typeof v === 'string' && v.length > 0 ? v : null);
  const photo = str(ev.meta.proofPhoto);
  const signature = str(ev.meta.signature);
  if (!photo && !signature) return null;
  return {
    photoUrl: photo ? imageUrl(photo) : null,
    signatureUrl: signature ? imageUrl(signature) : null,
    receivedBy: str(ev.meta.receivedBy),
    at: ev.createdAt.toISOString(),
  };
}

export async function getOrder(db: Db, auth: AuthContext, publicId: string): Promise<OrderDetail> {
  const order = await findOrder(db, auth, publicId);
  const [[shop], items, events, [people], adminGate, courierCfg] = await Promise.all([
    db.select().from(s.shops).where(eq(s.shops.id, order.shopId)).limit(1),
    db
      .select({ item: s.orderItems, productPublicId: s.products.publicId })
      .from(s.orderItems)
      .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
      .where(eq(s.orderItems.orderId, order.id))
      .orderBy(asc(s.orderItems.id)),
    db
      .select({ ev: s.orderEvents, actorName: actor.fullName })
      .from(s.orderEvents)
      .leftJoin(actor, eq(actor.id, s.orderEvents.actorId))
      .where(eq(s.orderEvents.orderId, order.id))
      .orderBy(asc(s.orderEvents.createdAt), asc(s.orderEvents.id)),
    db
      .select({
        agentName: agentUser.fullName,
        courierName: courierUser.fullName,
        courierPhone: courierUser.phone,
        courierVehicle: courierUser.vehicle,
        courierAvatar: courierUser.avatarUrl,
      })
      .from(s.orders)
      .leftJoin(agentUser, eq(agentUser.id, s.orders.agentId))
      .leftJoin(courierUser, eq(courierUser.id, s.orders.courierId))
      .where(eq(s.orders.id, order.id))
      .limit(1),
    requireAdminConfirmation(db),
    courierConfig(db),
  ]);
  if (!shop) throw AppError.notFound('Magazin topilmadi');
  const isAdmin = auth.role === 'ADMIN' || auth.role === 'MANAGER' || auth.role === 'OWNER';
  const failure =
    order.status === 'FAILED'
      ? failureOf(
          events.map((e) => ({
            fromStatus: e.ev.fromStatus,
            toStatus: e.ev.toStatus,
            note: e.ev.note,
            meta: e.ev.meta,
            createdAt: e.ev.createdAt,
            actorName: e.actorName,
          })),
          canRescheduleRole(auth.role),
        )
      : null;
  const outEvents: OrderEvent[] = events.map(({ ev, actorName }) => {
    let meta = ev.meta ?? null;
    if (meta && !isAdmin) {
      // GPS masofasi dilerga ko'rsatilmaydi (docs/13 §5.5).
      const rest = Object.fromEntries(
        Object.entries(meta).filter(([k]) => k !== 'distanceM' && k !== 'farFromShop'),
      );
      meta = Object.keys(rest).length > 0 ? rest : null;
    }
    return {
      from: ev.fromStatus,
      to: ev.toStatus,
      actorName,
      actorRole: ev.actorRole,
      note: ev.note,
      meta,
      at: ev.createdAt.toISOString(),
    };
  });
  const created = events[0]?.ev.meta;
  const rawChanges = created && Array.isArray(created.priceChanges) ? created.priceChanges : [];
  const priceChanges = rawChanges.filter(
    (c): c is { productId: string; expected: number; actual: number } =>
      typeof c === 'object' &&
      c !== null &&
      typeof (c as { productId?: unknown }).productId === 'string' &&
      typeof (c as { expected?: unknown }).expected === 'number' &&
      typeof (c as { actual?: unknown }).actual === 'number',
  );
  const totals = orderTotals(items.map(({ item }) => item));
  return {
    ...summaryOf(order, shop.publicId, shop.name, totals.packs),
    shop: {
      id: shop.publicId,
      name: shop.name,
      ownerFullName: shop.ownerFullName,
      ownerPhone: shop.ownerPhone,
      addressText: order.addressSnapshot.addressText,
      lat: shop.lat,
      lng: shop.lng,
    },
    items: items.map(({ item, productPublicId }) => ({
      productId: productPublicId,
      name: { uz: item.productSnapshot.nameUz, ru: item.productSnapshot.nameRu },
      slug: item.productSnapshot.slug,
      volumeMl: item.productSnapshot.volumeMl,
      measureUnit: item.productSnapshot.measureUnit ?? 'ml',
      imageUrl: imageUrl(item.productSnapshot.imageUrl),
      qtyPacks: item.qtyPacks,
      qtyLoose: item.qtyLoose,
      packSize: item.packSize,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
      pickedQty: item.pickedQty,
      pickedLoose: item.pickedLoose,
      pickNote: item.pickNote,
      isBonus: item.isBonus,
    })),
    events: outEvents,
    subtotal: order.subtotal,
    discount: order.discount,
    paymentStatus: order.paymentStatus,
    paidAmount: order.paidAmount,
    comment: order.comment,
    rejectReason: order.rejectReason,
    failure,
    agentName: people?.agentName ?? null,
    courier:
      people?.courierName && people.courierPhone
        ? {
            name: people.courierName,
            phone: people.courierPhone,
            vehicle: people.courierVehicle,
            avatarUrl: people.courierAvatar,
          }
        : null,
    offlineCreatedAt: order.offlineCreatedAt?.toISOString() ?? null,
    receiptCode: order.receiptCode,
    version: order.version,
    // B101: yetkazilmagan — qayta yuborilmaguncha ombor "Tayyor" bosa olmaydi.
    allowedTransitions: allowedTransitions(order.status, auth.role, {
      requireAdminConfirmation: adminGate,
      acceptIsDeparture: courierCfg.acceptIsDeparture,
    }).filter((t) => !(t === 'READY' && failure !== null && failure.rescheduledTo === null)),
    canEdit: canEditOrder(order, auth),
    priceChanges,
    deliveryProof: deliveryProofOf(events.map(({ ev }) => ev)),
  };
}

function summaryOf(order: OrderRow, shopId: string, shopName: string, packs: number): OrderSummary {
  return {
    id: order.publicId,
    number: order.number,
    invoiceNo: order.invoiceNo,
    status: order.status,
    shopId,
    shopName,
    total: order.total,
    totalPacks: packs,
    paymentMethod: order.paymentMethod,
    deliveryDate: order.deliveryDate,
    deliverySlot: order.deliverySlot,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    clientId: order.clientId,
    source: order.source,
    thumbs: [],
  };
}

/** Buyurtmalar mahsulot rasmlari (200px variant, ko'pi bilan 3 ta, takrorlanmasdan). */
export async function orderThumbs(
  db: DbExecutor,
  orderIds: readonly number[],
): Promise<Map<number, string[]>> {
  const map = new Map<number, string[]>();
  if (orderIds.length === 0) return map;
  const rows = await db
    .select({ orderId: s.orderItems.orderId, snap: s.orderItems.productSnapshot })
    .from(s.orderItems)
    .where(inArray(s.orderItems.orderId, [...orderIds]))
    .orderBy(asc(s.orderItems.id));
  for (const r of rows) {
    const list = map.get(r.orderId) ?? [];
    const key = r.snap.imageUrl;
    if (key) {
      const url = imageUrl(key.replace(/\.webp$/, '-200.webp'));
      if (list.length < 3 && !list.includes(url)) list.push(url);
    }
    map.set(r.orderId, list);
  }
  return map;
}

/** Ro'yxat qatorlari: buyurtma + magazin + blok soni. */
export async function orderSummaries(
  db: DbExecutor,
  where: SQL | undefined,
  opts: { limit: number; offset?: number; order?: 'created' | 'updated' },
): Promise<OrderSummary[]> {
  const packs =
    sql`(SELECT COALESCE(SUM(${s.orderItems.qtyPacks}), 0) FROM ${s.orderItems} WHERE ${s.orderItems.orderId} = ${s.orders.id})`.mapWith(
      Number,
    );
  const rows = await db
    .select({ order: s.orders, shopId: s.shops.publicId, shopName: s.shops.name, packs })
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .where(where)
    .orderBy(
      opts.order === 'updated' ? asc(s.orders.updatedAt) : desc(s.orders.createdAt),
      desc(s.orders.id),
    )
    .limit(opts.limit)
    .offset(opts.offset ?? 0);
  const thumbs = await orderThumbs(
    db,
    rows.map((r) => r.order.id),
  );
  return rows.map((r) => ({
    ...summaryOf(r.order, r.shopId, r.shopName, r.packs),
    thumbs: thumbs.get(r.order.id) ?? [],
  }));
}

/* ------------------------------------------------------------------ tahrir (NEW) */

export async function updateOrder(
  db: Db,
  auth: AuthContext,
  publicId: string,
  input: OrderUpdateInput,
  now = new Date(),
): Promise<OrderDetail> {
  const found = await findOrder(db, auth, publicId);
  const isManager = auth.role === 'ADMIN' || auth.role === 'MANAGER';
  if (!canEditOrder(found, auth)) {
    throw AppError.conflict(
      isManager
        ? 'Yakunlangan buyurtmani tahrirlab bo‘lmaydi'
        : 'Buyurtmani faqat «Yangi» holatda tahrirlash mumkin',
    );
  }
  if (found.version !== input.version) throw versionConflict();
  const [shop] = await db.select().from(s.shops).where(eq(s.shops.id, found.shopId)).limit(1);
  if (!shop) throw AppError.notFound('Magazin topilmadi');
  if (isManager) {
    // Admin qabul vaqti/ish kuniga bog'lanmaydi — faqat o'tgan sana bo'lmasin.
    if (input.deliveryDate < toIsoDay(tashkentDate(now))) {
      throw unprocessable(ErrorCode.DELIVERY_DATE_UNAVAILABLE, 'Sana o‘tib ketgan');
    }
  }
  const cfg = await agentConfig(db);
  if (!isManager) checkDelivery(cfg, input.deliveryDate, input.deliverySlot, now, now);
  const products = await pricedProducts(
    db,
    shop.priceListId,
    input.items.map((i) => i.productId),
  );
  const { lines } = priceLines(input.items, products, 'current', false);
  // Admin tahririda mavjud qatorlarning narxi muzlatilgan holicha qoladi, yangilari — joriy narx.
  const frozen = new Map(
    (
      await db
        .select({ productId: s.orderItems.productId, unitPrice: s.orderItems.unitPrice })
        .from(s.orderItems)
        .where(and(eq(s.orderItems.orderId, found.id), eq(s.orderItems.isBonus, false)))
    ).map((r) => [r.productId, r.unitPrice]),
  );
  const [prevBonus] = await db
    .select({ productId: s.products.publicId })
    .from(s.orderItems)
    .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
    .where(and(eq(s.orderItems.orderId, found.id), eq(s.orderItems.isBonus, true)))
    .limit(1);
  const hadBonus = prevBonus !== undefined;
  const priced = lines.map((l) => ({
    ...l,
    unitPrice: isManager ? (frozen.get(l.product.id) ?? l.unitPrice) : l.unitPrice,
  }));
  const totals = orderTotals(
    priced.map((l) => ({
      qtyPacks: l.qtyPacks,
      qtyLoose: l.qtyLoose,
      packSize: l.product.packSize,
      unitPrice: l.unitPrice,
    })),
  );
  const disc = discountOf(cfg.discount, priced);
  const payable = totals.total - disc.total;
  // Minimal summa va kredit limiti — diler uchun qat'iy; admin ogohlantirishni ekranda ko'radi.
  if (!isManager) {
    await checkBusinessRules(
      db,
      shop,
      payable,
      input.paymentMethod,
      found.id,
      found.paidAmount,
      totals.total,
    );
  }

  await db.transaction(async (tx) => {
    const order = await lockOrder(tx, found.id);
    if (order.version !== input.version || !canEditOrder(order, auth)) throw versionConflict();
    const held = STOCK_HELD_STATUSES.includes(order.status);
    const stockOpts = {
      orderId: order.id,
      userId: auth.userId,
      allowShortage: isManager && input.allowShortage === true,
      note: `${order.number}: tahrir`,
    };
    if (held) await applyStockEffect(tx, 'release', await orderStockLines(tx, order.id), stockOpts);
    await tx
      .update(s.orders)
      .set({
        deliveryDate: input.deliveryDate,
        deliverySlot: input.deliverySlot,
        paymentMethod: input.paymentMethod,
        comment: input.comment ?? null,
        subtotal: totals.total,
        discount: disc.total,
        total: payable,
        version: sql`${s.orders.version} + 1`,
      })
      .where(eq(s.orders.id, order.id));
    await tx.delete(s.orderItems).where(eq(s.orderItems.orderId, order.id));
    await tx.insert(s.orderItems).values(
      priced.map((l) => ({
        orderId: order.id,
        productId: l.product.id,
        productSnapshot: {
          slug: l.product.slug,
          nameUz: l.product.nameUz,
          nameRu: l.product.nameRu,
          volumeMl: l.product.volumeMl,
          measureUnit: l.product.measureUnit,
          imageUrl: l.product.imageUrl,
        },
        qtyPacks: l.qtyPacks,
        qtyLoose: l.qtyLoose,
        packSize: l.product.packSize,
        unitPrice: l.unitPrice,
        lineTotal: lineTotalOf(l.qtyPacks, l.qtyLoose, l.unitPrice, l.product.packSize),
      })),
    );
    // B75: bonus yangi miqdor bo'yicha qayta hisoblanadi. Admin "berilsinmi" demasa — avvalgidek.
    const bonus = bonusRows(
      cfg.bonus,
      isManager ? (input.applyBonus ?? hadBonus) : input.applyBonus === true,
      order.id,
      priced,
      input.bonusProductId ?? prevBonus?.productId,
    );
    if (bonus.length > 0) await tx.insert(s.orderItems).values(bonus);
    const shortages = held
      ? await applyStockEffect(tx, 'reserve', await orderStockLines(tx, order.id), stockOpts)
      : [];
    // Holat o'zgarmaydi; tarixda "tahrirlandi" ko'rinsin.
    await tx.insert(s.orderEvents).values({
      orderId: order.id,
      fromStatus: order.status,
      toStatus: order.status,
      actorId: auth.userId,
      actorRole: auth.role,
      note: null,
      meta: {
        edited: true,
        totalBefore: order.total,
        totalAfter: payable,
        ...discountMeta(disc),
        ...(shortages.length > 0 ? { shortage: shortages } : {}),
      },
    });
    await logActivity(tx, auth, {
      action: 'ORDER_EDITED',
      entity: 'order',
      entityId: order.publicId,
      summary: `${shop.name} — ${order.number} (${formatMoney(payable, false)})`,
      amount: payable,
    });
  });
  return getOrder(db, auth, publicId);
}

/* ------------------------------------------------------------------ holat o'tishi */

const TIMESTAMP_ON: Partial<Record<OrderStatus, keyof typeof s.orders.$inferInsert>> = {
  CONFIRMED: 'confirmedAt',
  READY: 'readyAt',
  ASSIGNED: 'assignedAt',
  ACCEPTED: 'acceptedAt',
  ON_THE_WAY: 'departedAt',
  DELIVERED: 'deliveredAt',
};

/** Buyurtmani tranzaksiya ichida qulflab o'qish (parallel o'tishlar ketma-ket bajariladi). */
async function lockOrder(tx: DbExecutor, orderId: number): Promise<OrderRow> {
  const [row] = await tx.select().from(s.orders).where(eq(s.orders.id, orderId)).for('update');
  if (!row) throw AppError.notFound('Buyurtma topilmadi');
  return row;
}

const versionConflict = () =>
  new AppError(409, ErrorCode.VERSION_CONFLICT, 'Buyurtma o‘zgargan — qayta oching');

/**
 * Yagona holat o'zgartirish yo'li (order-machine). Tranzaksiyada: buyurtma `FOR UPDATE`,
 * versiya (`If-Match` yoki `version`), ruxsat, qoldiq band qilish/bo'shatish, `order_events`.
 */
export async function transitionOrder(
  db: Db,
  auth: AuthContext,
  publicId: string,
  input: OrderTransitionInput,
  photoExists: (key: string) => boolean = () => false,
  files: CourierFiles = { proofExists: () => false, signatureExists: () => false },
): Promise<OrderDetail> {
  const found = await findOrder(db, auth, publicId);
  const to = input.to;
  // Kuryer "Yetkazilmadi" da tayyor sababni tanlaydi — izoh faqat "Boshqa" uchun majburiy.
  const reasonGiven =
    !!input.note || (to === 'FAILED' && !!input.failReason && input.failReason !== 'OTHER');
  if (requiresReason(to) && !reasonGiven) throw AppError.badRequest('Sabab majburiy');
  const [adminGate, cfg] = await Promise.all([requireAdminConfirmation(db), courierConfig(db)]);
  const machineOpts = {
    requireAdminConfirmation: adminGate,
    acceptIsDeparture: cfg.acceptIsDeparture,
  };
  const isManager = auth.role === 'ADMIN' || auth.role === 'MANAGER';
  const now = new Date();
  await db.transaction(async (tx) => {
    const order = await lockOrder(tx, found.id);
    if (input.version !== undefined && input.version !== order.version) throw versionConflict();
    try {
      assertTransition(order.status, to, auth.role, machineOpts);
    } catch (e) {
      const code =
        e instanceof Error && 'code' in e && e.code === 'INVALID_TRANSITION'
          ? ErrorCode.INVALID_TRANSITION
          : ErrorCode.FORBIDDEN_TRANSITION;
      throw new AppError(409, code, e instanceof Error ? e.message : 'O‘tish mumkin emas', {
        from: order.status,
        to,
      });
    }
    const steps = transitionSteps(order.status, to);
    // Kam topshirilgan bo'lsa — qoldiq ta'siridan oldin qatorlar kamaytiriladi.
    const delivered =
      to === 'DELIVERED'
        ? await applyDeliveredQuantities(tx, auth, order, input)
        : { set: {}, meta: {} };
    const shortages = await applyStockEffect(
      tx,
      stockEffect(order.status, to),
      await orderStockLines(tx, order.id),
      {
        orderId: order.id,
        userId: auth.userId,
        // Omborchi ham yig'ishni boshlay oladi — keyin haqiqiy miqdorni kamomad sifatida belgilaydi.
        allowShortage:
          input.allowShortage === true &&
          (isManager || (auth.role === 'WAREHOUSE' && to === 'PICKING')),
        note: `${order.number}: ${order.status} → ${to}`,
      },
    );
    const wh = await warehouseStep(tx, auth, order, to, input, photoExists);
    const cr = await courierStep(
      tx,
      auth,
      order,
      to,
      input,
      cfg,
      files,
      delivered.set.total ?? order.total,
    );
    const set: Partial<typeof s.orders.$inferInsert> = {
      ...wh.set,
      ...delivered.set,
      ...cr.set,
      status: to,
      version: sql`${s.orders.version} + 1` as unknown as number,
    };
    for (const step of steps) {
      const col = TIMESTAMP_ON[step.to];
      if (col) (set as Record<string, unknown>)[col] = now;
    }
    if (to === 'REJECTED' && input.note) set.rejectReason = input.note.slice(0, 255);
    // B101: yetkazilmagan buyurtmani ombor faqat admin/agent qayta yuborgandan keyin "Tayyor" qiladi.
    if (order.status === 'FAILED' && to === 'READY' && !(await rescheduledDayOf(tx, order.id))) {
      throw new AppError(
        409,
        ErrorCode.FORBIDDEN_TRANSITION,
        'Avval admin yoki agent qayta yuborish kunini belgilashi kerak',
        { from: order.status, to },
      );
    }
    await tx.update(s.orders).set(set).where(eq(s.orders.id, order.id));
    // B100: bekor/rad — oldindan olingan to'lov storno (moliyada buyurtma "yo'q" bo'ladi).
    const refunded =
      (to === 'CANCELLED' || to === 'REJECTED') && order.paidAmount > 0
        ? await refundOrderPayments(tx, auth, order)
        : 0;
    // Kuryer almashtirildi yoki qaytarib olindi — eski reys bo'sh qolsa o'chiriladi.
    if (order.tripId !== null && 'tripId' in set && set.tripId !== order.tripId) {
      await pruneEmptyTrip(tx, order.tripId);
    }
    const stepMeta: Record<string, unknown> = { ...wh.meta, ...delivered.meta, ...cr.meta };
    if (refunded > 0) stepMeta.refunded = refunded;
    for (const step of steps) {
      await tx.insert(s.orderEvents).values({
        orderId: order.id,
        fromStatus: step.from,
        toStatus: step.to,
        actorId: auth.userId,
        actorRole: auth.role,
        note: step.auto ? null : (input.note ?? null),
        lat: step.auto ? null : cr.lat,
        lng: step.auto ? null : cr.lng,
        meta: step.auto
          ? { auto: true }
          : Object.keys(stepMeta).length > 0 || shortages.length > 0
            ? { ...stepMeta, ...(shortages.length > 0 ? { shortage: shortages } : {}) }
            : null,
      });
    }
    const whAction =
      to === 'PICKING' && order.status !== 'PICK_ISSUE'
        ? 'PICK_STARTED'
        : to === 'READY' && order.status === 'PICKING'
          ? 'PICK_DONE'
          : to === 'ASSIGNED'
            ? 'COURIER_ASSIGNED'
            : null;
    if (whAction) {
      const courierName = typeof wh.meta.courierName === 'string' ? wh.meta.courierName : null;
      await logActivity(tx, auth, {
        action: whAction,
        entity: 'order',
        entityId: order.publicId,
        summary: `${order.number}${courierName ? ` → ${courierName}` : ''}`,
        amount: order.total,
      });
    }
    if (to === 'DELIVERED' || to === 'FAILED') {
      const amount = delivered.set.total ?? order.total;
      await logActivity(tx, auth, {
        action: to,
        entity: 'order',
        entityId: order.publicId,
        summary:
          to === 'DELIVERED'
            ? `${order.number}${cr.set.cashCollected ? ` · naqd ${formatMoney(cr.set.cashCollected)}` : ''}`
            : `${order.number} — ${input.failReason ?? ''}${input.note ? ` ${input.note}` : ''}`.trim(),
        amount,
        ...(cr.lat !== null && cr.lng !== null ? { lat: cr.lat, lng: cr.lng } : {}),
      });
    }
    await afterCourierStep(tx, order, to, now);
    for (const ev of eventsForTransition(order.status, to, steps, adminGate)) {
      await notifyOrder(tx, ev, order.id, {
        actorId: auth.userId,
        gate: adminGate,
        extra: { note: input.note ?? null, failReason: input.failReason ?? null },
      });
    }
    if (to === 'CANCELLED' || (order.status === 'PICK_ISSUE' && to === 'PICKING')) {
      await logActivity(tx, auth, {
        action: to === 'CANCELLED' ? 'ORDER_CANCELLED' : 'ORDER_CONTINUED',
        entity: 'order',
        entityId: order.publicId,
        summary: `${order.number}${input.note ? ` — ${input.note}` : ''}`,
        amount: order.total,
      });
    }
  });
  // B31: kuryer rad etdi (ASSIGNED → READY) — buyurtma endi uniki emas; javob ombor ko'rinishida.
  if (auth.role === 'COURIER' && to === 'READY') {
    return getOrder(db, { ...auth, role: 'WAREHOUSE' }, publicId);
  }
  return getOrder(db, auth, publicId);
}

/**
 * Majburiy holat tuzatish (docs/00 §5): faqat ADMIN, istalgan holatga, sabab majburiy.
 * Holat mashinasini chetlab o'tadi — shuning uchun `audit_logs` ga oldin/keyin yoziladi,
 * qoldiq esa baribir izchil saqlanadi (kamomadga ruxsat bilan).
 */
export async function forceOrderStatus(
  db: Db,
  auth: AuthContext,
  publicId: string,
  input: { to: OrderStatus; reason: string; version: number },
  ip: string,
): Promise<OrderDetail> {
  if (auth.role !== 'ADMIN') throw AppError.forbidden();
  const found = await findOrder(db, auth, publicId);
  await db.transaction(async (tx) => {
    const order = await lockOrder(tx, found.id);
    if (order.version !== input.version) throw versionConflict();
    if (order.status === input.to) throw AppError.badRequest('Buyurtma allaqachon shu holatda');
    const shortages = await applyStockEffect(
      tx,
      stockEffect(order.status, input.to),
      await orderStockLines(tx, order.id),
      {
        orderId: order.id,
        userId: auth.userId,
        allowShortage: true,
        note: `${order.number}: majburiy ${order.status} → ${input.to}`,
      },
    );
    const set: Partial<typeof s.orders.$inferInsert> = {
      status: input.to,
      version: sql`${s.orders.version} + 1` as unknown as number,
    };
    const col = TIMESTAMP_ON[input.to];
    if (col) (set as Record<string, unknown>)[col] = new Date();
    if (input.to === 'REJECTED') set.rejectReason = input.reason.slice(0, 255);
    await tx.update(s.orders).set(set).where(eq(s.orders.id, order.id));
    await tx.insert(s.orderEvents).values({
      orderId: order.id,
      fromStatus: order.status,
      toStatus: input.to,
      actorId: auth.userId,
      actorRole: auth.role,
      note: input.reason,
      meta: { forced: true, ...(shortages.length > 0 ? { shortage: shortages } : {}) },
    });
    await tx.insert(s.auditLogs).values({
      userId: auth.userId,
      action: 'ORDER_FORCE_STATUS',
      entity: 'order',
      entityId: order.publicId,
      before: { status: order.status, version: order.version },
      after: { status: input.to, reason: input.reason },
      ip: ip.slice(0, 45),
    });
  });
  return getOrder(db, auth, publicId);
}

/**
 * B101 `POST /orders/:id/reschedule` — yetkazilmagan buyurtmani yangi kunga qayta yuborish.
 * Holat o'zgarmaydi (FAILED qoladi): `FAILED → FAILED` hodisasi `meta.rescheduledTo` bilan
 * yoziladi, shundan keyin ombor "Tayyor" bosa oladi. Kunni qayta o'zgartirish ham mumkin.
 */
export async function rescheduleOrder(
  db: Db,
  auth: AuthContext,
  publicId: string,
  input: { deliveryDate: string; version?: number | undefined },
): Promise<OrderDetail> {
  if (!canRescheduleRole(auth.role)) throw AppError.forbidden();
  const found = await findOrder(db, auth, publicId);
  const now = new Date();
  assertRescheduleDate(input.deliveryDate, now);
  await db.transaction(async (tx) => {
    const order = await lockOrder(tx, found.id);
    if (input.version !== undefined && input.version !== order.version) throw versionConflict();
    if (order.status !== 'FAILED') {
      throw new AppError(
        409,
        ErrorCode.INVALID_TRANSITION,
        'Buyurtma «Yetkazilmadi» holatida emas',
        {
          from: order.status,
        },
      );
    }
    await tx
      .update(s.orders)
      .set({
        deliveryDate: input.deliveryDate,
        version: sql`${s.orders.version} + 1`,
      })
      .where(eq(s.orders.id, order.id));
    await tx.insert(s.orderEvents).values({
      orderId: order.id,
      fromStatus: 'FAILED',
      toStatus: 'FAILED',
      actorId: auth.userId,
      actorRole: auth.role,
      note: null,
      meta: { rescheduledTo: input.deliveryDate },
    });
  });
  return getOrder(db, auth, publicId);
}
