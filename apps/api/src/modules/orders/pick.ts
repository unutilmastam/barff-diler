import { orderTotals, type OrderStatus, type PickLineInput } from '@barff/shared';
import { and, eq } from 'drizzle-orm';
import type { DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import type { AuthContext } from '../../plugins/auth';
import { ensurePlannedTrip } from '../dispatch/trips';
import { applyStockEffect, type StockLine } from './stock';

/**
 * Ombor qadamlari (B12; docs/02 §4.3, docs/00 §5) — `transitionOrder` tranzaksiyasi ichida:
 * yig'ilgan miqdor (`picked_qty`), kamomad, kamaytirilgan miqdorga rozilik, kuryerga berish.
 */

type OrderRow = typeof s.orders.$inferSelect;

export interface WarehouseStepInput {
  items?: PickLineInput[] | undefined;
  courierId?: string | undefined;
  photoKey?: string | undefined;
}

export interface WarehouseStepResult {
  set: Partial<typeof s.orders.$inferInsert>;
  meta: Record<string, unknown>;
}

interface ItemRow {
  id: number;
  productId: number;
  publicId: string;
  name: string;
  qtyPacks: number;
  unitPrice: number;
  packSize: number;
  pickedQty: number | null;
}

async function itemRows(tx: DbExecutor, orderId: number): Promise<ItemRow[]> {
  const rows = await tx
    .select({
      id: s.orderItems.id,
      productId: s.orderItems.productId,
      publicId: s.products.publicId,
      snapshot: s.orderItems.productSnapshot,
      qtyPacks: s.orderItems.qtyPacks,
      unitPrice: s.orderItems.unitPrice,
      packSize: s.orderItems.packSize,
      pickedQty: s.orderItems.pickedQty,
    })
    .from(s.orderItems)
    .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
    .where(eq(s.orderItems.orderId, orderId));
  return rows.map((r) => ({ ...r, name: r.snapshot.nameUz }));
}

/** Kiritilgan qatorlarni buyurtma qatorlariga moslab, `picked_qty`/`pick_note` ni yozadi. */
async function savePicked(
  tx: DbExecutor,
  rows: ItemRow[],
  input: PickLineInput[],
): Promise<Map<number, number>> {
  const byPublic = new Map(rows.map((r) => [r.publicId, r]));
  const picked = new Map(rows.map((r) => [r.id, r.pickedQty ?? r.qtyPacks]));
  const seen = new Set<string>();
  for (const line of input) {
    const row = byPublic.get(line.productId);
    if (!row)
      throw AppError.badRequest('Buyurtmada bunday mahsulot yo‘q', { productId: line.productId });
    if (seen.has(line.productId)) throw AppError.badRequest('Mahsulot ikki marta yuborildi');
    seen.add(line.productId);
    if (line.pickedQty > row.qtyPacks) {
      throw AppError.badRequest('Yig‘ilgan miqdor buyurtmadan ko‘p', { productId: line.productId });
    }
    picked.set(row.id, line.pickedQty);
    await tx
      .update(s.orderItems)
      .set({ pickedQty: line.pickedQty, pickNote: line.note?.trim() ? line.note.trim() : null })
      .where(eq(s.orderItems.id, row.id));
  }
  return picked;
}

export async function warehouseStep(
  tx: DbExecutor,
  auth: AuthContext,
  order: OrderRow,
  to: OrderStatus,
  input: WarehouseStepInput,
  photoExists: (key: string) => boolean,
): Promise<WarehouseStepResult> {
  const from = order.status;
  const set: WarehouseStepResult['set'] = {};
  const meta: Record<string, unknown> = {};

  if (to === 'PICK_ISSUE') {
    if (!input.items || input.items.length === 0) {
      throw AppError.badRequest('Kamomad uchun qatorlarni yuboring');
    }
    const rows = await itemRows(tx, order.id);
    const picked = await savePicked(tx, rows, input.items);
    const issues = rows
      .filter((r) => (picked.get(r.id) ?? r.qtyPacks) < r.qtyPacks)
      .map((r) => ({
        productId: r.publicId,
        name: r.name,
        need: r.qtyPacks,
        picked: picked.get(r.id) ?? 0,
      }));
    if (issues.length === 0) throw AppError.badRequest('Kamomad yo‘q — «Tayyor» ni bosing');
    meta.issues = issues;
  }

  if (to === 'READY' && from === 'PICKING') {
    const rows = await itemRows(tx, order.id);
    if (input.items) {
      const picked = await savePicked(tx, rows, input.items);
      const short = rows.find((r) => (picked.get(r.id) ?? 0) < r.qtyPacks);
      if (short) {
        throw AppError.conflict('Hamma qator belgilanmagan — kamomad bo‘lsa «Kamomad» ni tanlang', {
          productId: short.publicId,
        });
      }
    }
    for (const r of rows) {
      await tx.update(s.orderItems).set({ pickedQty: r.qtyPacks }).where(eq(s.orderItems.id, r.id));
    }
    if (input.photoKey) {
      if (!photoExists(input.photoKey)) throw AppError.badRequest('Rasm topilmadi — qayta yuklang');
      await tx.insert(s.orderFiles).values({
        orderId: order.id,
        kind: 'PACKED_PHOTO',
        path: input.photoKey,
        uploadedBy: auth.userId,
      });
      meta.photo = true;
    }
  }

  // Magazin kamaytirilgan miqdorga rozi (docs/00 §5): qatorlar picked_qty ga tushadi, ortiqcha band bo'shaydi.
  if (from === 'PICK_ISSUE' && to === 'PICKING') {
    const rows = await itemRows(tx, order.id);
    const reduced = rows.filter((r) => r.pickedQty !== null && r.pickedQty < r.qtyPacks);
    if (reduced.length > 0) {
      const left = rows.filter((r) => (r.pickedQty ?? r.qtyPacks) > 0);
      if (left.length === 0) {
        throw AppError.conflict('Hech narsa yig‘ilmadi — buyurtmani bekor qiling');
      }
      const release: StockLine[] = [];
      for (const r of reduced) {
        const next = r.pickedQty ?? 0;
        release.push({
          productId: r.productId,
          qty: r.qtyPacks - next,
          name: r.name,
          publicId: r.publicId,
        });
        if (next === 0) {
          await tx.delete(s.orderItems).where(eq(s.orderItems.id, r.id));
        } else {
          await tx
            .update(s.orderItems)
            .set({ qtyPacks: next, lineTotal: next * r.unitPrice })
            .where(eq(s.orderItems.id, r.id));
        }
      }
      await applyStockEffect(tx, 'release', release, {
        orderId: order.id,
        userId: auth.userId,
        allowShortage: true,
        note: `${order.number}: kamaytirilgan miqdor`,
      });
      const totals = orderTotals(
        left.map((r) => ({
          qtyPacks: r.pickedQty ?? r.qtyPacks,
          packSize: r.packSize,
          unitPrice: r.unitPrice,
        })),
      );
      set.subtotal = totals.total;
      set.total = Math.max(totals.total - order.discount, 0);
      meta.reduced = reduced.map((r) => ({
        productId: r.publicId,
        name: r.name,
        from: r.qtyPacks,
        to: r.pickedQty ?? 0,
      }));
      meta.totalBefore = order.total;
      meta.totalAfter = set.total;
    }
  }

  if (to === 'ASSIGNED') {
    if (!input.courierId) throw AppError.badRequest('Kuryerni tanlang');
    const [courier] = await tx
      .select({ id: s.users.id, publicId: s.users.publicId, name: s.users.fullName })
      .from(s.users)
      .where(
        and(
          eq(s.users.publicId, input.courierId),
          eq(s.users.role, 'COURIER'),
          eq(s.users.isActive, true),
        ),
      )
      .limit(1);
    if (!courier) throw AppError.badRequest('Kuryer topilmadi yoki faol emas');
    if (from === 'ASSIGNED' && order.courierId === courier.id) {
      throw AppError.badRequest('Buyurtma allaqachon shu kuryerda');
    }
    set.courierId = courier.id;
    // Reys (B13): kuryerning shu kundagi rejalashtirilgan reysi.
    set.tripId = await ensurePlannedTrip(tx, courier.id, order.deliveryDate);
    meta.courierId = courier.publicId;
    meta.courierName = courier.name;
    if (from === 'ASSIGNED') meta.reassigned = true;
  }

  // Kuryerdan qaytdi (ASSIGNED → READY) yoki yetkazilmay qaytgan (FAILED → READY): qayta biriktiriladi.
  if (to === 'READY' && (from === 'ASSIGNED' || from === 'FAILED')) {
    set.courierId = null;
    set.tripId = null;
  }

  return { set, meta };
}

/** Tayyor yuk rasmi (oxirgisi). */
export async function packedPhotoKey(tx: DbExecutor, orderId: number): Promise<string | null> {
  const rows = await tx
    .select({ path: s.orderFiles.path })
    .from(s.orderFiles)
    .where(and(eq(s.orderFiles.orderId, orderId), eq(s.orderFiles.kind, 'PACKED_PHOTO')))
    .orderBy(s.orderFiles.id);
  return rows.at(-1)?.path ?? null;
}
