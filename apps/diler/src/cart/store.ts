import { useAuth } from '@barff/core';
import { newClientId } from '@barff/shared';
import { useEffect } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Bitta mahsulotdan eng ko'p yashik (xato bosishdan himoya). */
export const MAX_PACKS = 999;

export interface CartState {
  /** Savat egasi (foydalanuvchi id) — boshqa hisob kirsa savat tozalanadi. */
  ownerId: string | null;
  /** productId → yashik soni (> 0). */
  lines: Record<string, number>;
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
  setQty: (productId: string, packs: number) => void;
  /** Qatorni olib tashlaydi va eski miqdorni qaytaradi (Undo uchun). */
  remove: (productId: string) => number;
  setShop: (shopId: string | null) => void;
  /** Katalogda yo'q (o'chirilgan / narxi olingan) mahsulotlarni olib tashlash. */
  prune: (validIds: ReadonlySet<string>) => void;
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
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      ownerId: null,
      lines: {},
      shopId: null,
      orderKey: newClientId(),
      editing: null,
      setQty: (productId, packs) => {
        set((state) => {
          const qty = Math.max(0, Math.min(MAX_PACKS, Math.trunc(packs)));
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
      prune: (validIds) => {
        set((state) => {
          const entries = Object.entries(state.lines).filter(([id]) => validIds.has(id));
          if (entries.length === Object.keys(state.lines).length) return state;
          return { lines: Object.fromEntries(entries) };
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
            shopId: null,
            editing: null,
            orderKey: newClientId(),
          };
        });
      },
      clear: () => {
        set({ lines: {}, editing: null });
      },
      completed: () => {
        set({ lines: {}, editing: null, shopId: null, orderKey: newClientId() });
      },
      startEdit: (order, lines) => {
        set({
          lines,
          shopId: order.shopId,
          editing: { id: order.id, number: order.number, version: order.version },
        });
      },
      cancelEdit: () => {
        set({ lines: {}, editing: null });
      },
    }),
    {
      name: 'barff-cart-v1',
      version: 3,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        ownerId: s.ownerId,
        lines: s.lines,
        shopId: s.shopId,
        orderKey: s.orderKey,
        editing: s.editing,
      }),
      // v1 → v2: magazin bog'lanishi; v2 → v3: idempotentlik kaliti, tahrir (savat saqlanadi).
      migrate: (persisted) => ({
        shopId: null,
        orderKey: newClientId(),
        editing: null,
        ...(persisted as object),
      }),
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
  packs: number;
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
  const totals: CartTotals = { packs: 0, units: 0, sum: 0, lines: 0 };
  for (const [id, packs] of Object.entries(lines)) {
    const p = byId.get(id);
    if (p?.packPrice == null) continue;
    totals.packs += packs;
    totals.units += packs * p.packSize;
    totals.sum += packs * p.packPrice;
    totals.lines += 1;
  }
  return totals;
}

/** Minimal summagacha qancha qoldi (0 — yetdi yoki chegara yo'q). */
export function missingToMinimum(sum: number, minOrderAmount: number | null): number {
  if (minOrderAmount === null || minOrderAmount <= 0) return 0;
  return Math.max(0, minOrderAmount - sum);
}
