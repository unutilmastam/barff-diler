import { useAuth } from '@barff/core';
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
  setQty: (productId: string, packs: number) => void;
  /** Katalogda yo'q (o'chirilgan / narxi olingan) mahsulotlarni olib tashlash. */
  prune: (validIds: ReadonlySet<string>) => void;
  bindOwner: (userId: string) => void;
  clear: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      ownerId: null,
      lines: {},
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
      prune: (validIds) => {
        set((state) => {
          const entries = Object.entries(state.lines).filter(([id]) => validIds.has(id));
          if (entries.length === Object.keys(state.lines).length) return state;
          return { lines: Object.fromEntries(entries) };
        });
      },
      bindOwner: (userId) => {
        set((state) => (state.ownerId === userId ? state : { ownerId: userId, lines: {} }));
      },
      clear: () => {
        set({ lines: {} });
      },
    }),
    {
      name: 'barff-cart-v1',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ ownerId: s.ownerId, lines: s.lines }),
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
