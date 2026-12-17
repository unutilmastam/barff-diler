import { describe, expect, it } from 'vitest';
import { computeBonus } from './bonus';
import { computeDiscount, scaleDiscount, type DiscountRule } from './discount';

const rule: DiscountRule = {
  enabled: true,
  products: [{ productId: 'olma', pct: 5 }],
  tiers: [
    { minPacks: 50, pct: 3 },
    { minPacks: 100, pct: 5 },
  ],
};

describe('B76: chegirma', () => {
  it('mahsulot foizi + eng katta mos blok bosqichi (qolgan summaga)', () => {
    const r = computeDiscount(
      [
        { productId: 'olma', qtyPacks: 40, lineTotal: 1_920_000 },
        { productId: 'anor', qtyPacks: 20, lineTotal: 960_000 },
      ],
      rule,
    );
    expect(r.products).toEqual([{ productId: 'olma', pct: 5, amount: 96_000 }]);
    // 60 blok → 3%: (2 880 000 − 96 000) × 3% = 83 520
    expect(r.tier).toEqual({ minPacks: 50, pct: 3, amount: 83_520 });
    expect(r.total).toBe(179_520);
  });

  it('o‘chiq yoki mos kelmasa — 0', () => {
    expect(
      computeDiscount([{ productId: 'anor', qtyPacks: 10, lineTotal: 480_000 }], rule).total,
    ).toBe(0);
    expect(
      computeDiscount([{ productId: 'olma', qtyPacks: 10, lineTotal: 480_000 }], {
        ...rule,
        enabled: false,
      }).total,
    ).toBe(0);
  });

  it('qisman topshirishda mutanosib', () => {
    expect(scaleDiscount(100_000, 1_000_000, 500_000)).toBe(50_000);
    expect(scaleDiscount(0, 1_000_000, 500_000)).toBe(0);
  });
});

describe('B75: bonus', () => {
  it('har mahsulot o‘zidan: floor(qty/10)×1', () => {
    expect(
      computeBonus(
        [
          { productId: 'a', qtyPacks: 25 },
          { productId: 'b', qtyPacks: 9 },
        ],
        { enabled: true, everyPacks: 10, bonusPacks: 1, scope: 'product' },
      ),
    ).toEqual([{ productId: 'a', packs: 2 }]);
  });

  it('B81: barcha mahsulot birga — jami bloklar, tanlangan yoki eng ko‘p olingan', () => {
    const rule = { enabled: true, everyPacks: 10, bonusPacks: 1, scope: 'order' as const };
    const items = [
      { productId: 'a', qtyPacks: 4 },
      { productId: 'b', qtyPacks: 7 },
      { productId: 'c', qtyPacks: 9 },
    ];
    expect(computeBonus(items, rule)).toEqual([{ productId: 'c', packs: 2 }]);
    expect(computeBonus(items, rule, 'a')).toEqual([{ productId: 'a', packs: 2 }]);
    expect(computeBonus(items, rule, 'zz')).toEqual([{ productId: 'c', packs: 2 }]);
    expect(computeBonus(items.slice(0, 1), rule)).toEqual([]);
  });
});
