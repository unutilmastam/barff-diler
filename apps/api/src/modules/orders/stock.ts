import {
  ErrorCode,
  type StockEffect,
  type StockMovementType,
  type StockShortage,
  totalUnits,
} from '@barff/shared';
import { eq, inArray, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';

/**
 * Buyurtma qoldig'i (docs/02 §4.2): tasdiqlanganda `stock.reserved += qty`, bekor/rad qilinsa
 * bo'shatiladi, yetkazilganda sarflanadi. Har doim tranzaksiya ichida, `stock` qatorlari
 * `FOR UPDATE` bilan qulflanadi — ikki parallel tasdiq bitta qoldiqni ikki marta band qilmaydi.
 */

export interface StockLine {
  productId: number;
  /** Donada. */
  qty: number;
  packSize: number;
  name: string;
  publicId: string;
}

interface StockRow {
  productId: number;
  onHand: number;
  reserved: number;
}

/** Buyurtma qatorlari (mahsulot bo'yicha yig'ilgan). */
export async function orderStockLines(tx: DbExecutor, orderId: number): Promise<StockLine[]> {
  const rows = await tx
    .select({
      productId: s.orderItems.productId,
      packs: s.orderItems.qtyPacks,
      loose: s.orderItems.qtyLoose,
      packSize: s.orderItems.packSize,
      snapshot: s.orderItems.productSnapshot,
      publicId: s.products.publicId,
    })
    .from(s.orderItems)
    .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
    .where(eq(s.orderItems.orderId, orderId));
  const by = new Map<number, StockLine>();
  for (const r of rows) {
    const qty = totalUnits(r.packs, r.loose, r.packSize);
    const prev = by.get(r.productId);
    if (prev) prev.qty += qty;
    else
      by.set(r.productId, {
        productId: r.productId,
        qty,
        packSize: r.packSize,
        name: r.snapshot.nameUz,
        publicId: r.publicId,
      });
  }
  return [...by.values()];
}

/** `stock` qatorlarini qulflab o'qiydi; yo'q bo'lsa 0 bilan yaratadi. */
async function lockStock(tx: DbExecutor, productIds: number[]): Promise<Map<number, StockRow>> {
  if (productIds.length === 0) return new Map();
  await tx
    .insert(s.stock)
    .values(productIds.map((productId) => ({ productId })))
    .onDuplicateKeyUpdate({ set: { productId: sql`${s.stock.productId}` } });
  const rows = await tx
    .select({
      productId: s.stock.productId,
      onHand: s.stock.onHand,
      reserved: s.stock.reserved,
    })
    .from(s.stock)
    .where(inArray(s.stock.productId, productIds))
    .orderBy(s.stock.productId)
    .for('update');
  return new Map(rows.map((r) => [r.productId, r]));
}

export interface ApplyStockOptions {
  orderId: number;
  userId: number;
  /** true — qoldiq yetmasa ham band qilish (ADMIN/MANAGER yoki majburiy tuzatish). */
  allowShortage: boolean;
  note: string;
}

/**
 * Holat o'tishining qoldiqqa ta'sirini qo'llaydi. Kamomad bo'lsa va ruxsat yo'q — 409
 * `STOCK_NOT_ENOUGH` (`details.lines`). Qaytaradi: kamomad qatorlari (ruxsat bilan o'tganda).
 */
export async function applyStockEffect(
  tx: DbExecutor,
  effect: StockEffect,
  lines: StockLine[],
  opts: ApplyStockOptions,
): Promise<StockShortage[]> {
  if (!effect || lines.length === 0) return [];
  const locked = await lockStock(
    tx,
    lines.map((l) => l.productId),
  );
  const shortages: StockShortage[] = [];
  if (effect === 'reserve') {
    for (const l of lines) {
      const row = locked.get(l.productId);
      const available = row ? row.onHand - row.reserved : 0;
      if (available < l.qty) {
        shortages.push({
          productId: l.publicId,
          name: l.name,
          need: l.qty,
          available: Math.max(available, 0),
          packSize: l.packSize,
        });
      }
    }
    if (shortages.length > 0 && !opts.allowShortage) {
      throw new AppError(409, ErrorCode.STOCK_NOT_ENOUGH, 'Omborda yetarli qoldiq yo‘q', {
        lines: shortages,
      });
    }
  }
  for (const l of lines) {
    const where = eq(s.stock.productId, l.productId);
    switch (effect) {
      case 'reserve':
        await tx
          .update(s.stock)
          .set({ reserved: sql`${s.stock.reserved} + ${l.qty}` })
          .where(where);
        break;
      case 'release':
        await tx
          .update(s.stock)
          .set({ reserved: sql`GREATEST(${s.stock.reserved} - ${l.qty}, 0)` })
          .where(where);
        break;
      case 'consume':
        await tx
          .update(s.stock)
          .set({
            onHand: sql`${s.stock.onHand} - ${l.qty}`,
            reserved: sql`GREATEST(${s.stock.reserved} - ${l.qty}, 0)`,
          })
          .where(where);
        break;
      case 'consumeUnreserved':
        await tx
          .update(s.stock)
          .set({ onHand: sql`${s.stock.onHand} - ${l.qty}` })
          .where(where);
        break;
    }
  }
  const type: StockMovementType =
    effect === 'reserve' ? 'RESERVE' : effect === 'release' ? 'UNRESERVE' : 'OUT';
  await tx.insert(s.stockMovements).values(
    lines.map((l) => ({
      productId: l.productId,
      type,
      qty: type === 'OUT' ? -l.qty : l.qty,
      orderId: opts.orderId,
      userId: opts.userId,
      note: opts.note.slice(0, 255),
    })),
  );
  return shortages;
}
