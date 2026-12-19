import {
  formatAmount,
  type BonusRule,
  type DiscountRule,
  ErrorCode,
  V2_SETTING_DEFAULTS,
  type OrderFlowSettings,
  orderTotals,
  receiptPath,
  type PublicReceipt,
  type Receipt,
  type ReceiptKind,
  type ReceiptMethod,
  type ReceiptSettings,
  type ReceiptSnapshot,
  type ScheduleSettings,
} from '@barff/shared';
import { and, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { randomBytes } from 'node:crypto';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { scopedOrders } from '../../lib/scope';
import { ulid } from '../../lib/ulid';
import type { AuthContext } from '../../plugins/auth';
import { logActivity } from '../activity/log';
import { agentConfig, requireAdminConfirmation } from './service';

/** Cheklar (docs/14): snapshot bir marta yoziladi, ommaviy havola — `/c/<code>`. */

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const COMPANY_NAME = 'BARFF';

/** 10 belgili tasodifiy kod (50 bit) — taxmin qilib bo'lmaydi. */
export function receiptCode(): string {
  const bytes = randomBytes(10);
  let out = '';
  for (const b of bytes) out += CROCKFORD.charAt(b & 31);
  return out;
}

type ReceiptRow = typeof s.receipts.$inferSelect;

export function toReceipt(r: ReceiptRow): Receipt {
  return {
    id: r.publicId,
    kind: r.kind,
    code: r.code,
    path: receiptPath(r.code),
    snapshot: r.snapshot,
    createdAt: r.createdAt.toISOString(),
  };
}

async function receiptSettings(db: Db) {
  const rows = await db
    .select({ key: s.settings.key, value: s.settings.value })
    .from(s.settings)
    .where(
      inArray(s.settings.key, [
        'receipt_enabled_agent',
        'receipt_enabled_courier',
        'receipt_footer_text',
        'receipt_phone',
      ]),
    );
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const bool = (k: string, d: boolean) => {
    const v = m.get(k);
    return typeof v === 'boolean' ? v : d;
  };
  const footer = m.get('receipt_footer_text');
  const phone = m.get('receipt_phone');
  return {
    agent: bool('receipt_enabled_agent', V2_SETTING_DEFAULTS.receipt_enabled_agent),
    courier: bool('receipt_enabled_courier', V2_SETTING_DEFAULTS.receipt_enabled_courier),
    footer: typeof footer === 'string' ? footer : V2_SETTING_DEFAULTS.receipt_footer_text,
    phone: typeof phone === 'string' && phone.length > 0 ? phone : null,
  };
}

const agentUser = alias(s.users, 'r_agent');
const courierUser = alias(s.users, 'r_courier');

async function findOrderForReceipt(db: Db, auth: AuthContext, publicId: string) {
  const [row] = await db
    .select({
      order: s.orders,
      shop: s.shops,
      agentName: agentUser.fullName,
      courierName: courierUser.fullName,
    })
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .leftJoin(agentUser, eq(agentUser.id, s.orders.agentId))
    .leftJoin(courierUser, eq(courierUser.id, s.orders.courierId))
    .where(scopedOrders(auth, eq(s.orders.publicId, publicId), isNull(s.orders.deletedAt)))
    .limit(1);
  if (!row) throw AppError.notFound('Buyurtma topilmadi');
  return row;
}

/** Yetkazish cheki uchun: qabul qiluvchi (DELIVERED hodisasi meta'sidan). */
async function deliveryFacts(db: Db, orderId: number): Promise<{ receivedBy: string | null }> {
  const [ev] = await db
    .select({ meta: s.orderEvents.meta })
    .from(s.orderEvents)
    .where(and(eq(s.orderEvents.orderId, orderId), eq(s.orderEvents.toStatus, 'DELIVERED')))
    .orderBy(desc(s.orderEvents.id))
    .limit(1);
  const by = ev?.meta?.receivedBy;
  return { receivedBy: typeof by === 'string' ? by : null };
}

/** POST /orders/:id/receipts — chek yaratish (yoki o'zgarmagan bo'lsa mavjudini qaytarish). */
export async function createReceipt(
  db: Db,
  auth: AuthContext,
  orderPublicId: string,
  kind: ReceiptKind,
  now = new Date(),
): Promise<{ receipt: Receipt; created: boolean }> {
  const cfg = await receiptSettings(db);
  // Kuryer faqat yetkazish chekini beradi (docs/14 §3), diler — buyurtma chekini.
  if (auth.role === 'COURIER' && kind !== 'DELIVERY') throw AppError.forbidden();
  if (auth.role === 'AGENT' && kind !== 'ORDER') throw AppError.forbidden();
  if (auth.role === 'COURIER' && !cfg.courier) {
    throw AppError.forbidden('Chek o‘chirilgan (admin sozlamalari)');
  }
  if (auth.role === 'AGENT' && !cfg.agent) {
    throw AppError.forbidden('Chek o‘chirilgan (admin sozlamalari)');
  }
  const { order, shop, agentName, courierName } = await findOrderForReceipt(
    db,
    auth,
    orderPublicId,
  );
  if (auth.role === 'AGENT' && order.agentId !== auth.userId) {
    throw AppError.notFound('Buyurtma topilmadi');
  }
  if (order.status === 'CANCELLED' || order.status === 'REJECTED') {
    throw new AppError(409, ErrorCode.CONFLICT, 'Bekor qilingan buyurtmaga chek berilmaydi');
  }
  if (kind === 'DELIVERY' && order.status !== 'DELIVERED') {
    throw new AppError(409, ErrorCode.CONFLICT, 'Yetkazish cheki faqat topshirilgandan keyin');
  }

  // Buyurtma o'zgarmagan bo'lsa — o'sha chek (kod barqaror qoladi).
  const [existing] = await db
    .select()
    .from(s.receipts)
    .where(
      and(
        eq(s.receipts.orderId, order.id),
        eq(s.receipts.kind, kind),
        gt(s.receipts.createdAt, order.updatedAt),
      ),
    )
    .orderBy(desc(s.receipts.createdAt))
    .limit(1);
  if (existing) return { receipt: toReceipt(existing), created: false };

  const items = await db.select().from(s.orderItems).where(eq(s.orderItems.orderId, order.id));
  const lines = items.map((i) => ({
    name: `${i.productSnapshot.nameUz} ${formatAmount(i.productSnapshot.volumeMl, i.productSnapshot.measureUnit)}${i.isBonus ? ' (bonus)' : ''}`,
    qtyPacks: i.qtyPacks,
    qtyLoose: i.qtyLoose,
    packSize: i.packSize,
    unitPrice: i.unitPrice,
    lineTotal: i.lineTotal,
  }));
  const totals = orderTotals(lines);
  const delivery = kind === 'DELIVERY' ? await deliveryFacts(db, order.id) : null;
  const snapshot: ReceiptSnapshot = {
    kind,
    orderNumber: order.number,
    issuedAt: now.toISOString(),
    company: { name: COMPANY_NAME, phone: cfg.phone },
    shop: {
      name: shop.name,
      ownerFullName: shop.ownerFullName,
      addressText: order.addressSnapshot.addressText,
    },
    lines,
    totalPacks: totals.packs,
    totalPieces: totals.pieces,
    total: order.total,
    paymentMethod: order.paymentMethod,
    deliveryDate: order.deliveryDate,
    deliverySlot: order.deliverySlot,
    agentName: agentName ?? null,
    courierName: courierName ?? null,
    cashCollected: delivery ? (order.cashCollected ?? 0) : null,
    // Magazin qarzi (balans manfiy — qarz) chek paytidagi holatda.
    debtAfter: delivery ? Math.max(-shop.balance, 0) : null,
    receivedBy: delivery?.receivedBy ?? null,
    footerText: cfg.footer,
  };

  const publicId = ulid(now.getTime());
  for (let attempt = 0; ; attempt++) {
    const code = receiptCode();
    try {
      await db.transaction(async (tx) => {
        await tx.insert(s.receipts).values({
          publicId,
          orderId: order.id,
          kind,
          code,
          snapshot,
          createdBy: auth.userId,
          createdAt: now,
          updatedAt: now,
        });
        // updatedAt o'zgarmaydi — aks holda chek "eskirgan" bo'lib qoladi.
        await tx
          .update(s.orders)
          .set({ receiptCode: code, updatedAt: order.updatedAt })
          .where(eq(s.orders.id, order.id));
      });
      break;
    } catch (e) {
      if (attempt < 3 && isDuplicate(e)) continue;
      throw e;
    }
  }
  const [row] = await db
    .select()
    .from(s.receipts)
    .where(eq(s.receipts.publicId, publicId))
    .limit(1);
  if (!row) throw AppError.notFound('Chek topilmadi');
  return { receipt: toReceipt(row), created: true };
}

function isDuplicate(e: unknown): boolean {
  let cur: unknown = e;
  for (let i = 0; i < 3 && cur && typeof cur === 'object'; i++) {
    if ((cur as { code?: unknown }).code === 'ER_DUP_ENTRY') return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}

/** GET /orders/:id/receipts */
export async function listReceipts(
  db: Db,
  auth: AuthContext,
  orderPublicId: string,
): Promise<Receipt[]> {
  const { order } = await findOrderForReceipt(db, auth, orderPublicId);
  const rows = await db
    .select()
    .from(s.receipts)
    .where(eq(s.receipts.orderId, order.id))
    .orderBy(desc(s.receipts.createdAt));
  return rows.map(toReceipt);
}

/** POST /receipts/:id/printed — qanday berilganini qayd etish (activity_log RECEIPT_GIVEN). */
export async function markPrinted(
  db: Db,
  auth: AuthContext,
  receiptPublicId: string,
  method: ReceiptMethod,
): Promise<void> {
  const [row] = await db
    .select({ receipt: s.receipts, order: s.orders })
    .from(s.receipts)
    .innerJoin(s.orders, eq(s.orders.id, s.receipts.orderId))
    .where(scopedOrders(auth, eq(s.receipts.publicId, receiptPublicId)))
    .limit(1);
  if (!row) throw AppError.notFound('Chek topilmadi');
  await db.transaction(async (tx) => {
    await tx
      .update(s.receipts)
      .set({ method, printedCount: sql`${s.receipts.printedCount} + 1` })
      .where(eq(s.receipts.id, row.receipt.id));
    await logActivity(tx, auth, {
      action: 'RECEIPT_GIVEN',
      entity: 'order',
      entityId: row.order.publicId,
      summary: `${row.order.number} — ${method}`,
    });
  });
}

/** GET /public/receipts/:code — autentifikatsiyasiz; faqat snapshot va holat. */
export async function publicReceipt(db: Db, code: string): Promise<PublicReceipt> {
  const [row] = await db
    .select({ snapshot: s.receipts.snapshot, status: s.orders.status })
    .from(s.receipts)
    .innerJoin(s.orders, eq(s.orders.id, s.receipts.orderId))
    .where(and(eq(s.receipts.code, code), isNull(s.orders.deletedAt)))
    .limit(1);
  if (!row) throw AppError.notFound('Chek topilmadi');
  return { snapshot: row.snapshot, status: row.status };
}

/* ------------------------------------------------------------------ admin sozlamalari */

const SETTING_KEYS = {
  enabledAgent: 'receipt_enabled_agent',
  enabledCourier: 'receipt_enabled_courier',
  phone: 'receipt_phone',
  footerText: 'receipt_footer_text',
  defaultWidth: 'receipt_default_width',
} as const satisfies Record<keyof ReceiptSettings, string>;

export async function getReceiptSettings(db: Db): Promise<ReceiptSettings> {
  const cfg = await receiptSettings(db);
  const [w] = await db
    .select({ value: s.settings.value })
    .from(s.settings)
    .where(eq(s.settings.key, SETTING_KEYS.defaultWidth))
    .limit(1);
  return {
    enabledAgent: cfg.agent,
    enabledCourier: cfg.courier,
    phone: cfg.phone ?? '',
    footerText: cfg.footer,
    defaultWidth: w?.value === 80 ? 80 : 58,
  };
}

export async function updateReceiptSettings(
  db: Db,
  patch: Partial<ReceiptSettings>,
): Promise<ReceiptSettings> {
  const entries = (Object.keys(SETTING_KEYS) as (keyof ReceiptSettings)[])
    .filter((k) => patch[k] !== undefined)
    .map((k) => ({ key: SETTING_KEYS[k], value: patch[k] }));
  if (entries.length > 0) {
    await db
      .insert(s.settings)
      .values(entries)
      .onDuplicateKeyUpdate({ set: { value: sql`VALUES(${s.settings.value})` } });
  }
  return getReceiptSettings(db);
}

/** Admin → Buyurtma jarayoni (B20): `require_admin_confirmation`, o'zgarish auditga yoziladi. */
/** B75: bonus qoidasi (admin). */
export async function getBonusRule(db: Db): Promise<BonusRule> {
  return (await agentConfig(db)).bonus;
}

export async function updateBonusRule(
  db: Db,
  auth: AuthContext,
  ip: string,
  next: BonusRule,
): Promise<BonusRule> {
  const before = await getBonusRule(db);
  await db.transaction(async (tx) => {
    await tx
      .insert(s.settings)
      .values({ key: 'bonus_rule', value: next })
      .onDuplicateKeyUpdate({ set: { value: next } });
    await tx.insert(s.auditLogs).values({
      userId: auth.userId,
      action: 'settings.bonus',
      entity: 'settings',
      entityId: 'bonus_rule',
      before,
      after: next,
      ip: ip.slice(0, 45),
    });
  });
  return getBonusRule(db);
}

export async function getDiscountRule(db: Db): Promise<DiscountRule> {
  return (await agentConfig(db)).discount;
}

/** B76: chegirma qoidasi (mahsulot foizi + blok soni bo'yicha pog'onalar). */
export async function updateDiscountRule(
  db: Db,
  auth: AuthContext,
  ip: string,
  next: DiscountRule,
): Promise<DiscountRule> {
  const before = await getDiscountRule(db);
  await db.transaction(async (tx) => {
    await tx
      .insert(s.settings)
      .values({ key: 'discount_rule', value: next })
      .onDuplicateKeyUpdate({ set: { value: next } });
    await tx.insert(s.auditLogs).values({
      userId: auth.userId,
      action: 'settings.discount',
      entity: 'settings',
      entityId: 'discount_rule',
      before,
      after: next,
      ip: ip.slice(0, 45),
    });
  });
  return getDiscountRule(db);
}

export async function getOrderFlowSettings(db: Db): Promise<OrderFlowSettings> {
  return { requireAdminConfirmation: await requireAdminConfirmation(db) };
}

export async function updateOrderFlowSettings(
  db: Db,
  auth: AuthContext,
  ip: string,
  next: OrderFlowSettings,
): Promise<OrderFlowSettings> {
  const before = await getOrderFlowSettings(db);
  if (before.requireAdminConfirmation !== next.requireAdminConfirmation) {
    await db.transaction(async (tx) => {
      await tx
        .insert(s.settings)
        .values({ key: 'require_admin_confirmation', value: next.requireAdminConfirmation })
        .onDuplicateKeyUpdate({ set: { value: next.requireAdminConfirmation } });
      await tx.insert(s.auditLogs).values({
        userId: auth.userId,
        action: 'settings.order_flow',
        entity: 'settings',
        entityId: 'require_admin_confirmation',
        before,
        after: next,
        ip: ip.slice(0, 45),
      });
    });
  }
  return getOrderFlowSettings(db);
}

/* B90: ish vaqti — ish kunlari, "bugun" qabul tugash soati, yetkazish oraliqlari. */
export async function getScheduleSettings(db: Db): Promise<ScheduleSettings> {
  const c = await agentConfig(db);
  return {
    workingDays: [...c.workingDays].sort((a, b) => a - b),
    orderCutoffTime: c.orderCutoffTime,
    deliverySlots: c.deliverySlots,
  };
}

export async function updateScheduleSettings(
  db: Db,
  auth: AuthContext,
  ip: string,
  input: ScheduleSettings,
): Promise<ScheduleSettings> {
  const before = await getScheduleSettings(db);
  const next: ScheduleSettings = {
    workingDays: [...input.workingDays].sort((a, b) => a - b),
    orderCutoffTime: input.orderCutoffTime,
    deliverySlots: [...input.deliverySlots].sort(),
  };
  const rows: [string, unknown][] = [
    ['working_days', next.workingDays],
    ['order_cutoff_time', next.orderCutoffTime],
    ['delivery_slots', next.deliverySlots],
  ];
  await db.transaction(async (tx) => {
    for (const [key, value] of rows) {
      await tx.insert(s.settings).values({ key, value }).onDuplicateKeyUpdate({ set: { value } });
    }
    await tx.insert(s.auditLogs).values({
      userId: auth.userId,
      action: 'settings.schedule',
      entity: 'settings',
      entityId: 'schedule',
      before,
      after: next,
      ip: ip.slice(0, 45),
    });
  });
  return getScheduleSettings(db);
}
