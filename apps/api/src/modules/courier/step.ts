import {
  cashToCollect,
  COURIER_SETTING_DEFAULTS,
  ErrorCode,
  SIGNATURE_MODES,
  V2_SETTING_DEFAULTS,
  distanceMeters,
  formatMoney,
  lineTotalOf,
  orderTotals,
  splitUnits,
  totalUnits,
  type CourierConfig,
  type OrderStatus,
  type orderTransitionSchema,
  scaleDiscount,
} from '@barff/shared';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import type { AuthContext } from '../../plugins/auth';
import { applyStockEffect, type StockLine } from '../orders/stock';

/**
 * Kuryer o'tishlari (B14, docs/02 §4.5) — `transitionOrder` tranzaksiyasi ichida chaqiriladi.
 *   - `ACCEPTED` / `ON_THE_WAY`: reys ACTIVE, kuryer BUSY.
 *   - `DELIVERED`: haqiqatda topshirilgan miqdor (kam bo'lsa qolgani omborga qaytadi), naqd
 *     (farq bo'lsa izoh majburiy), dalil rasmi va imzo (sozlamaga ko'ra), qarz jurnali.
 *   - `FAILED`: sabab majburiy; yuk band holatda qoladi (ombor/admin `READY` ga qaytaradi).
 */

type TransitionInput = z.output<typeof orderTransitionSchema>;
type OrderRow = typeof s.orders.$inferSelect;
type OrderSet = Partial<typeof s.orders.$inferInsert>;

export interface CourierFiles {
  proofExists: (key: string) => boolean;
  signatureExists: (key: string) => boolean;
}

export interface CourierStepResult {
  set: OrderSet;
  meta: Record<string, unknown>;
  lat: number | null;
  lng: number | null;
}

/** Kuryer sozlamalari (admin `settings`). */
export async function courierConfig(db: DbExecutor): Promise<CourierConfig> {
  const rows = await db
    .select({ key: s.settings.key, value: s.settings.value })
    .from(s.settings)
    .where(
      inArray(s.settings.key, [
        'courier_accept_is_departure',
        'courier_signature_mode',
        'courier_photo_required',
        'receipt_enabled_courier',
      ]),
    );
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const bool = (k: string, d: boolean) => {
    const v = m.get(k);
    return typeof v === 'boolean' ? v : d;
  };
  const mode = m.get('courier_signature_mode');
  return {
    acceptIsDeparture: bool(
      'courier_accept_is_departure',
      COURIER_SETTING_DEFAULTS.courier_accept_is_departure,
    ),
    signatureMode:
      SIGNATURE_MODES.find((x) => x === mode) ?? COURIER_SETTING_DEFAULTS.courier_signature_mode,
    photoRequired: bool('courier_photo_required', COURIER_SETTING_DEFAULTS.courier_photo_required),
    receiptEnabled: bool('receipt_enabled_courier', V2_SETTING_DEFAULTS.receipt_enabled_courier),
  };
}

/**
 * `DELIVERED` dan oldin (qoldiq ta'siridan oldin): kam topshirilgan qatorlar kamaytiriladi va
 * ortig'i band'dan chiqariladi — keyingi "sarflash" faqat topshirilganini ayiradi.
 */
export async function applyDeliveredQuantities(
  tx: DbExecutor,
  auth: AuthContext,
  order: OrderRow,
  input: TransitionInput,
): Promise<{ set: OrderSet; meta: Record<string, unknown> }> {
  if (!input.delivered || input.delivered.length === 0) return { set: {}, meta: {} };
  const rows = await tx
    .select({
      id: s.orderItems.id,
      productId: s.orderItems.productId,
      publicId: s.products.publicId,
      snapshot: s.orderItems.productSnapshot,
      qtyPacks: s.orderItems.qtyPacks,
      qtyLoose: s.orderItems.qtyLoose,
      packSize: s.orderItems.packSize,
      unitPrice: s.orderItems.unitPrice,
    })
    .from(s.orderItems)
    .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
    // B75: bonus qatorlari qisman topshirishda o'zgarmaydi.
    .where(and(eq(s.orderItems.orderId, order.id), eq(s.orderItems.isBonus, false)));
  // Hisob donada: `units` (yangi ilova) yoki `qty` blok (eski ilova / offline navbat).
  const need = new Map(rows.map((r) => [r.id, totalUnits(r.qtyPacks, r.qtyLoose, r.packSize)]));
  const byPublic = new Map(rows.map((r) => [r.publicId, r]));
  const next = new Map(need);
  const seen = new Set<string>();
  for (const l of input.delivered) {
    const row = byPublic.get(l.productId);
    if (!row)
      throw AppError.badRequest('Buyurtmada bunday mahsulot yo‘q', { productId: l.productId });
    if (seen.has(l.productId)) throw AppError.badRequest('Mahsulot ikki marta yuborildi');
    seen.add(l.productId);
    const units = l.units ?? (l.qty ?? 0) * row.packSize;
    if (units > (need.get(row.id) ?? 0)) {
      throw AppError.badRequest('Topshirilgan miqdor buyurtmadan ko‘p', { productId: l.productId });
    }
    next.set(row.id, units);
  }
  const reduced = rows.filter((r) => (next.get(r.id) ?? 0) < (need.get(r.id) ?? 0));
  if (reduced.length === 0) return { set: {}, meta: {} };
  const left = rows.filter((r) => (next.get(r.id) ?? 0) > 0);
  if (left.length === 0) {
    throw AppError.conflict('Hech narsa topshirilmadi — «Yetkazilmadi» ni tanlang');
  }
  const release: StockLine[] = [];
  for (const r of reduced) {
    const units = next.get(r.id) ?? 0;
    release.push({
      productId: r.productId,
      qty: (need.get(r.id) ?? 0) - units,
      packSize: r.packSize,
      name: r.snapshot.nameUz,
      publicId: r.publicId,
    });
    if (units === 0) await tx.delete(s.orderItems).where(eq(s.orderItems.id, r.id));
    else {
      const { packs, loose } = splitUnits(units, r.packSize);
      await tx
        .update(s.orderItems)
        .set({
          qtyPacks: packs,
          qtyLoose: loose,
          lineTotal: lineTotalOf(packs, loose, r.unitPrice, r.packSize),
          pickedQty: packs,
          pickedLoose: loose,
        })
        .where(eq(s.orderItems.id, r.id));
    }
  }
  // Qaytgan mahsulot omborda qoladi: faqat band bo'shatiladi.
  await applyStockEffect(tx, 'release', release, {
    orderId: order.id,
    userId: auth.userId,
    allowShortage: true,
    note: `${order.number}: kuryerdan qaytdi`,
  });
  const totals = orderTotals(
    left.map((r) => {
      const { packs, loose } = splitUnits(next.get(r.id) ?? 0, r.packSize);
      return { qtyPacks: packs, qtyLoose: loose, packSize: r.packSize, unitPrice: r.unitPrice };
    }),
  );
  // B76: chegirma qaytgan mahsulotga mutanosib kichrayadi.
  const discount = scaleDiscount(order.discount, order.subtotal, totals.total);
  const total = Math.max(totals.total - discount, 0);
  return {
    set: { subtotal: totals.total, discount, total },
    meta: {
      returned: reduced.map((r) => ({
        productId: r.publicId,
        name: r.snapshot.nameUz,
        from: need.get(r.id) ?? 0,
        to: next.get(r.id) ?? 0,
        packSize: r.packSize,
      })),
      totalBefore: order.total,
      totalAfter: total,
    },
  };
}

/** Kuryer holati: faol (qabul qilingan / yo'ldagi) buyurtmasi bo'lsa BUSY, aks holda FREE (OFF tegilmaydi). */
export async function refreshCourierStatus(tx: DbExecutor, courierId: number): Promise<void> {
  const [row] = await tx
    .select({ n: sql<string>`COUNT(*)` })
    .from(s.orders)
    .where(
      and(eq(s.orders.courierId, courierId), inArray(s.orders.status, ['ACCEPTED', 'ON_THE_WAY'])),
    );
  const busy = Number(row?.n ?? 0) > 0;
  await tx
    .update(s.users)
    .set({ courierStatus: busy ? 'BUSY' : 'FREE' })
    .where(
      and(eq(s.users.id, courierId), inArray(s.users.courierStatus, busy ? ['FREE'] : ['BUSY'])),
    );
}

/** Reys: birinchi qabulda ACTIVE; hamma buyurtmasi yakunlansa DONE va naqd jami. */
async function updateTrip(tx: DbExecutor, tripId: number, now: Date): Promise<void> {
  const [trip] = await tx
    .select()
    .from(s.deliveryTrips)
    .where(eq(s.deliveryTrips.id, tripId))
    .limit(1);
  if (!trip) return;
  const orders = await tx
    .select({ status: s.orders.status, cash: s.orders.cashCollected })
    .from(s.orders)
    .where(eq(s.orders.tripId, tripId));
  const open = orders.some((o) => ['ASSIGNED', 'ACCEPTED', 'ON_THE_WAY'].includes(o.status));
  const cashTotal = orders.reduce((n, o) => n + (o.status === 'DELIVERED' ? (o.cash ?? 0) : 0), 0);
  await tx
    .update(s.deliveryTrips)
    .set({
      status: open ? 'ACTIVE' : 'DONE',
      startedAt: trip.startedAt ?? now,
      finishedAt: open ? null : now,
      cashTotal,
    })
    .where(eq(s.deliveryTrips.id, tripId));
}

export async function courierStep(
  tx: DbExecutor,
  auth: AuthContext,
  order: OrderRow,
  to: OrderStatus,
  input: TransitionInput,
  cfg: CourierConfig,
  files: CourierFiles,
  /** `applyDeliveredQuantities` dan keyingi summa (kamaygan bo'lsa). */
  totalAfter: number,
): Promise<CourierStepResult> {
  const set: OrderSet = {};
  const meta: Record<string, unknown> = {};
  const geo = input.geo;
  const lat = geo ? Number(geo.lat.toFixed(6)) : null;
  const lng = geo ? Number(geo.lng.toFixed(6)) : null;
  if (auth.role !== 'COURIER') return { set, meta, lat, lng };

  // "Ishdaman" majburiy (mijoz talabi, SAVOLLAR #97): "Dam" da topshiriqni ko'radi, lekin qabul qilmaydi.
  if (order.status === 'ASSIGNED' && (to === 'ACCEPTED' || to === 'ON_THE_WAY')) {
    const [me] = await tx
      .select({ status: s.users.courierStatus })
      .from(s.users)
      .where(eq(s.users.id, auth.userId))
      .limit(1);
    if (me?.status === 'OFF') {
      throw new AppError(
        409,
        ErrorCode.COURIER_OFF_DUTY,
        'Buyurtmani qabul qilish uchun avval «Ishdaman» ni yoqing',
      );
    }
  }

  if (geo) {
    const snap = order.addressSnapshot;
    meta.distanceM = Math.round(distanceMeters(geo, { lat: snap.lat, lng: snap.lng }));
    if (geo.accuracyM !== undefined) meta.accuracyM = Math.round(geo.accuracyM);
  }

  if (to === 'DELIVERED') {
    const expected = cashToCollect({
      paymentMethod: order.paymentMethod,
      total: totalAfter,
      paidAmount: order.paidAmount,
    });
    let cash = 0;
    if (order.paymentMethod === 'CASH') {
      if (input.cashCollected === undefined)
        throw AppError.badRequest('Olingan naqd summani kiriting');
      cash = input.cashCollected;
      if (cash !== expected && !input.note) {
        throw AppError.badRequest(
          `Summa kutilgandan farq qiladi (${formatMoney(expected)}) — izoh yozing`,
          { expected },
        );
      }
      meta.cashExpected = expected;
    } else if (input.cashCollected !== undefined && input.cashCollected > 0) {
      throw AppError.badRequest('Bu buyurtma naqd emas — pul olinmaydi');
    }
    if (cfg.photoRequired && !input.proofPhotoKey) throw AppError.badRequest('Yuk rasmini oling');
    if (cfg.signatureMode === 'required' && !input.signatureKey) {
      throw AppError.badRequest('Qabul qiluvchi imzosi kerak');
    }
    if (input.proofPhotoKey) {
      if (!files.proofExists(input.proofPhotoKey)) {
        throw AppError.badRequest('Rasm topilmadi — qayta yuklang');
      }
      await tx.insert(s.orderFiles).values({
        orderId: order.id,
        kind: 'PROOF_PHOTO',
        path: input.proofPhotoKey,
        uploadedBy: auth.userId,
      });
      meta.proofPhoto = input.proofPhotoKey;
    }
    if (input.signatureKey && cfg.signatureMode !== 'off') {
      if (!files.signatureExists(input.signatureKey)) {
        throw AppError.badRequest('Imzo topilmadi — qayta yuklang');
      }
      await tx.insert(s.orderFiles).values({
        orderId: order.id,
        kind: 'SIGNATURE',
        path: input.signatureKey,
        uploadedBy: auth.userId,
      });
      meta.signature = input.signatureKey;
    }
    if (input.receivedBy) meta.receivedBy = input.receivedBy;

    const paid = order.paidAmount + cash;
    set.cashCollected = cash;
    set.paidAmount = paid;
    set.paymentStatus = paid >= totalAfter ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';
    meta.cashCollected = cash;

    // Qarz jurnali (docs/10): yetkazilgan summa qarzga, olingan naqd — to'lov.
    await tx.insert(s.ledgerEntries).values({
      shopId: order.shopId,
      orderId: order.id,
      type: 'ORDER_DEBIT',
      amount: -totalAfter,
      note: `${order.number}: yetkazildi`,
      createdBy: auth.userId,
    });
    if (cash > 0) {
      const [pay] = await tx.insert(s.ledgerEntries).values({
        shopId: order.shopId,
        orderId: order.id,
        type: 'PAYMENT_CASH',
        amount: cash,
        note: `${order.number}: kuryerga naqd`,
        createdBy: auth.userId,
      });
      // B17: to'lov taqsimoti — shu buyurtmaga (ortig'i magazin avansi).
      const applied = Math.min(cash, Math.max(totalAfter - order.paidAmount, 0));
      if (applied > 0) {
        await tx
          .insert(s.paymentAllocations)
          .values({ ledgerEntryId: pay.insertId, orderId: order.id, amount: applied });
      }
    }
    await tx
      .update(s.shops)
      .set({ balance: sql`${s.shops.balance} + ${cash - totalAfter}` })
      .where(eq(s.shops.id, order.shopId));
  }

  if (to === 'FAILED') {
    if (!input.failReason) throw AppError.badRequest('Sababni tanlang');
    meta.failReason = input.failReason;
  }

  return { set, meta, lat, lng };
}

/** Tranzaksiya oxirida: reys va kuryer holati (o'tish yozilgandan keyin). */
export async function afterCourierStep(
  tx: DbExecutor,
  order: OrderRow,
  to: OrderStatus,
  now: Date,
): Promise<void> {
  if (!order.courierId) return;
  if (!['ACCEPTED', 'ON_THE_WAY', 'DELIVERED', 'FAILED'].includes(to)) return;
  if (order.tripId !== null) await updateTrip(tx, order.tripId, now);
  await refreshCourierStatus(tx, order.courierId);
}
