import { useAuth } from '@barff/core';
import {
  computeDiscount,
  lineTotalOf,
  newClientId,
  splitUnits,
  type DiscountRule,
} from '@barff/shared';
import { useEffect } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Bitta mahsulotdan eng ko'p blok (xato bosishdan himoya). */
export const MAX_PACKS = 999;
/** Bitta mahsulotdan eng ko'p dona. */
export const MAX_UNITS = 99_999;

/**
 * Hisob birligi (SAVOLLAR #128): BLOK — katalog va savatda blok soni/narxi, DONA — dona soni/narxi.
 * Savatda miqdor har doim DONADA saqlanadi; buyurtmada blok + dona ga ajratiladi.
 */
export type QtyUnit = 'PACK' | 'PIECE';

/** Ekrandagi son: BLOK rejimida butun bloklar, DONA rejimida jami dona. */
export function shownQty(units: number, packSize: number, unit: QtyUnit): number {
  return unit === 'PACK' ? Math.floor(units / Math.max(packSize, 1)) : units;
}

/** Ekrandagi son → savatdagi dona (BLOK rejimida ortiqcha dona saqlanadi). */
export function unitsFromShown(
  shown: number,
  prevUnits: number,
  packSize: number,
  unit: QtyUnit,
): number {
  if (unit === 'PIECE') return shown;
  const size = Math.max(packSize, 1);
  return shown * size + (prevUnits % size);
}

/** Ekrandagi son chegarasi. */
export function maxShown(packSize: number, unit: QtyUnit): number {
  return unit === 'PACK' ? MAX_PACKS : Math.min(MAX_UNITS, MAX_PACKS * Math.max(packSize, 1));
}

export interface CartState {
  /** Savat egasi (foydalanuvchi id) — boshqa hisob kirsa savat tozalanadi. */
  ownerId: string | null;
  /** productId → DONA soni (> 0). */
  lines: Record<string, number>;
  /** Eski (v3) savatdagi blok soni — katalog kelganda donaga aylantiriladi. */
  legacyPacks: Record<string, number>;
  /** Tanlangan hisob birligi (DONA | BLOK). */
  unit: QtyUnit;
  /**
   * Savat bog'langan magazin (docs/13 §4) — narx shu magazin narx turidan olinadi
   * (`/products?shopId=`). Magazin tanlash — B09; null — standart narx turi.
   */
  shopId: string | null;
  /**
   * Idempotency-Key (docs/13 §5.5): savat yaratilganda beriladi, yuborilgach yangilanadi —
   * ikki marta bosilsa ham bitta buyurtma.
   */
  orderKey: string;
  /** NEW buyurtmani tahrirlash rejimi (docs/13 §8). */
  editing: { id: string; number: string; version: number } | null;
  setQty: (productId: string, units: number) => void;
  setUnit: (unit: QtyUnit) => void;
  /** Qatorni olib tashlaydi va eski miqdorni qaytaradi (Undo uchun). */
  remove: (productId: string) => number;
  setShop: (shopId: string | null) => void;
  /** Katalogda yo'q (o'chirilgan / narxi olingan) mahsulotlarni olib tashlash; eski savatni aylantirish. */
  prune: (products: readonly { id: string; packSize: number }[]) => void;
  bindOwner: (userId: string) => void;
  clear: () => void;
  /** Yuborildi: savat bo'shaydi, yangi kalit. */
  completed: () => void;
  /** Buyurtmani savatga yuklab tahrirlash. */
  startEdit: (
    order: { id: string; number: string; version: number; shopId: string },
    lines: Record<string, number>,
  ) => void;
  cancelEdit: () => void;
  /** B73: tahrirlashni to'xtatish, lekin mahsulotlar va magazin qoladi (yangi savdo bo'ladi). */
  detachEdit: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      ownerId: null,
      lines: {},
      legacyPacks: {},
      unit: 'PACK',
      shopId: null,
      orderKey: newClientId(),
      editing: null,
      setUnit: (unit) => {
        set((state) => (state.unit === unit ? state : { unit }));
      },
      setQty: (productId, units) => {
        set((state) => {
          const qty = Math.max(0, Math.min(MAX_UNITS, Math.trunc(units)));
          const lines = Object.fromEntries(
            Object.entries(state.lines).filter(([id]) => id !== productId),
          );
          if (qty > 0) lines[productId] = qty;
          return { lines };
        });
      },
      remove: (productId) => {
        const prev = get().lines[productId] ?? 0;
        if (prev > 0) get().setQty(productId, 0);
        return prev;
      },
      setShop: (shopId) => {
        set((state) => (state.shopId === shopId ? state : { shopId }));
      },
      prune: (products) => {
        set((state) => {
          const size = new Map(products.map((p) => [p.id, p.packSize]));
          const legacy = Object.entries(state.legacyPacks);
          const entries = Object.entries(state.lines).filter(([id]) => size.has(id));
          if (legacy.length === 0 && entries.length === Object.keys(state.lines).length) {
            return state;
          }
          const lines = Object.fromEntries(entries);
          for (const [id, packs] of legacy) {
            const ps = size.get(id);
            if (ps !== undefined && packs > 0) lines[id] = (lines[id] ?? 0) + packs * ps;
          }
          return { lines, legacyPacks: {} };
        });
      },
      bindOwner: (userId) => {
        set((state) => {
          if (state.ownerId === userId) return state;
          // Egasiz savat (yangi qurilma) — shu sessiyada yig'ilgan: saqlanadi (Bosh ekranda
          // tanlangan magazin katalogga o'tganda yo'qolmasin).
          if (state.ownerId === null) return { ownerId: userId };
          return {
            ownerId: userId,
            lines: {},
            legacyPacks: {},
            shopId: null,
            editing: null,
            orderKey: newClientId(),
          };
        });
      },
      clear: () => {
        set({ lines: {}, legacyPacks: {}, editing: null });
      },
      completed: () => {
        set({
          lines: {},
          legacyPacks: {},
          editing: null,
          shopId: null,
          orderKey: newClientId(),
        });
      },
      startEdit: (order, lines) => {
        set({
          lines,
          legacyPacks: {},
          shopId: order.shopId,
          editing: { id: order.id, number: order.number, version: order.version },
        });
      },
      cancelEdit: () => {
        set({ lines: {}, editing: null });
      },
      detachEdit: () => {
        set({ editing: null, orderKey: newClientId() });
      },
    }),
    {
      name: 'barff-cart-v1',
      version: 4,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        ownerId: s.ownerId,
        lines: s.lines,
        legacyPacks: s.legacyPacks,
        unit: s.unit,
        shopId: s.shopId,
        orderKey: s.orderKey,
        editing: s.editing,
      }),
      // v1 → v2: magazin bog'lanishi; v2 → v3: idempotentlik kaliti, tahrir (savat saqlanadi);
      // v3 → v4: qatorlar donada — eski blok sonlari `legacyPacks` ga, katalog kelganda aylanadi.
      migrate: (persisted, version) => {
        const old = (persisted ?? {}) as Partial<CartState>;
        const base = {
          shopId: null,
          orderKey: newClientId(),
          editing: null,
          unit: 'PACK' as QtyUnit,
          ...old,
        };
        if (version < 4) return { ...base, lines: {}, legacyPacks: old.lines ?? {} };
        return { legacyPacks: {}, ...base };
      },
    },
  ),
);

/** Joriy foydalanuvchining savati (hisob almashsa — bo'sh). */
export function useCart() {
  const { user } = useAuth();
  const bindOwner = useCartStore((s) => s.bindOwner);
  useEffect(() => {
    if (user) bindOwner(user.id);
  }, [user, bindOwner]);
  return useCartStore();
}

export interface CartTotals {
  /** Butun bloklar (qatorlar bo'yicha). */
  packs: number;
  /** Bloklarga to'lmagan ortiqcha dona (qatorlar bo'yicha). */
  loose: number;
  /** Jami dona. */
  units: number;
  sum: number;
  lines: number;
}

/** Jami — joriy katalog narxlari bo'yicha (savatda narx saqlanmaydi). */
export function cartTotals(
  lines: Readonly<Record<string, number>>,
  products: readonly { id: string; packPrice: number | null; packSize: number }[],
): CartTotals {
  const byId = new Map(products.map((p) => [p.id, p]));
  const totals: CartTotals = { packs: 0, loose: 0, units: 0, sum: 0, lines: 0 };
  for (const [id, units] of Object.entries(lines)) {
    const p = byId.get(id);
    if (p?.packPrice == null) continue;
    const { packs, loose } = splitUnits(units, p.packSize);
    totals.packs += packs;
    totals.loose += loose;
    totals.units += units;
    totals.sum += lineTotalOf(packs, loose, p.packPrice, p.packSize);
    totals.lines += 1;
  }
  return totals;
}

/** Minimal summagacha qancha qoldi (0 — yetdi yoki chegara yo'q). */
export function missingToMinimum(sum: number, minOrderAmount: number | null): number {
  if (minOrderAmount === null || minOrderAmount <= 0) return 0;
  return Math.max(0, minOrderAmount - sum);
}

/** B76: savatdagi chegirma (server bilan bir xil qoida — `computeDiscount`). */
export function discountFor(
  lines: Readonly<Record<string, number>>,
  products: readonly { id: string; packPrice: number | null; packSize: number }[],
  rule: DiscountRule,
): number {
  if (!rule.enabled) return 0;
  const byId = new Map(products.map((p) => [p.id, p]));
  const rows: { productId: string; qtyPacks: number; lineTotal: number }[] = [];
  for (const [id, units] of Object.entries(lines)) {
    const p = byId.get(id);
    if (p?.packPrice == null) continue;
    const { packs, loose } = splitUnits(units, p.packSize);
    rows.push({
      productId: id,
      qtyPacks: packs,
      lineTotal: lineTotalOf(packs, loose, p.packPrice, p.packSize),
    });
  }
  return computeDiscount(rows, rule).total;
}
