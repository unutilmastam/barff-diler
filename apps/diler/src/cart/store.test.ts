import { beforeEach, describe, expect, it } from 'vitest';
import { cartTotals, MAX_PACKS, missingToMinimum, useCartStore } from './store';

const s = () => useCartStore.getState();

describe('savat (Zustand)', () => {
  beforeEach(() => {
    useCartStore.setState({ ownerId: null, lines: {}, shopId: null });
  });

  it('setQty: qo‘shish, chegaralash, 0 — olib tashlash', () => {
    s().setQty('a', 2);
    s().setQty('b', 5000);
    s().setQty('c', -3);
    s().setQty('d', 2.7);
    expect(s().lines).toEqual({ a: 2, b: MAX_PACKS, d: 2 });
    s().setQty('a', 0);
    expect(s().lines).toEqual({ b: MAX_PACKS, d: 2 });
  });

  it('prune: katalogda yo‘q mahsulotlar olib tashlanadi', () => {
    s().setQty('a', 1);
    s().setQty('b', 1);
    s().prune(new Set(['a']));
    expect(s().lines).toEqual({ a: 1 });
  });

  it('bindOwner: boshqa foydalanuvchi — savat tozalanadi', () => {
    s().bindOwner('u1');
    s().setQty('a', 3);
    s().bindOwner('u1');
    expect(s().lines).toEqual({ a: 3 });
    s().bindOwner('u2');
    expect(s().lines).toEqual({});
    expect(s().ownerId).toBe('u2');
  });

  it('bindOwner: egasiz savat (yangi qurilma) — magazin va qatorlar saqlanadi', () => {
    s().setShop('SHOP1');
    s().setQty('a', 2);
    s().bindOwner('u1');
    expect(s().shopId).toBe('SHOP1');
    expect(s().lines).toEqual({ a: 2 });
  });

  it('localStorage ga saqlanadi', () => {
    s().setQty('a', 4);
    const raw = localStorage.getItem('barff-cart-v1');
    expect(raw).toContain('"a":4');
  });

  it('cartTotals: joriy narx bo‘yicha, narxsiz/yo‘q mahsulot hisoblanmaydi', () => {
    const totals = cartTotals({ a: 2, b: 1, c: 5 }, [
      { id: 'a', packPrice: 120_000, packSize: 12 },
      { id: 'b', packPrice: null, packSize: 12 },
    ]);
    expect(totals).toEqual({ packs: 2, units: 24, sum: 240_000, lines: 1 });
  });

  it('remove: eski miqdorni qaytaradi (Undo), qayta qo‘yish mumkin', () => {
    s().setQty('a', 4);
    expect(s().remove('a')).toBe(4);
    expect(s().lines).toEqual({});
    expect(s().remove('a')).toBe(0);
    s().setQty('a', 4);
    expect(s().lines).toEqual({ a: 4 });
  });

  it('setShop: magazin bog‘lanadi; boshqa hisob — magazin ham tozalanadi', () => {
    s().bindOwner('u1');
    s().setShop('SHOP1');
    expect(s().shopId).toBe('SHOP1');
    s().bindOwner('u2');
    expect(s().shopId).toBeNull();
  });

  it('missingToMinimum: chegaragacha qolgan summa', () => {
    expect(missingToMinimum(270_000, 500_000)).toBe(230_000);
    expect(missingToMinimum(600_000, 500_000)).toBe(0);
    expect(missingToMinimum(1, null)).toBe(0);
  });
});
