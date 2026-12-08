import { describe, expect, it } from 'vitest';
import {
  availabilityOf,
  isJuiceFlavor,
  priceListItemsUpdateSchema,
  productInputSchema,
  unitPrice,
} from './catalog';

describe('availabilityOf', () => {
  it('OUT / LOW / IN_STOCK', () => {
    expect(availabilityOf(0, 10)).toBe('OUT');
    expect(availabilityOf(-3, 10)).toBe('OUT');
    expect(availabilityOf(10, 10)).toBe('LOW');
    expect(availabilityOf(1, 0)).toBe('IN_STOCK');
    expect(availabilityOf(11, 10)).toBe('IN_STOCK');
  });
});

describe('unitPrice', () => {
  it('yashik narxi / dona, butun so‘m', () => {
    expect(unitPrice(156_000, 12)).toBe(13_000);
    expect(unitPrice(100_000, 3)).toBe(33_333);
    expect(unitPrice(100, 0)).toBe(0);
  });
});

describe('isJuiceFlavor', () => {
  it('faqat ma’lum ta’mlar', () => {
    expect(isJuiceFlavor('granat')).toBe(true);
    expect(isJuiceFlavor('banan')).toBe(false);
  });
});

describe('productInputSchema', () => {
  const valid = {
    slug: 'Anor-1L',
    categorySlug: 'premium',
    nameUz: 'Anor sharbati',
    nameUzCyrl: 'Анор шарбати',
    nameRu: 'Гранатовый сок',
    flavor: 'granat',
    volumeMl: 1000,
    packSize: 12,
    packWeightG: null,
    shelfLifeDays: 365,
    sku: '  ',
    barcode: '',
    imageKey: 'products/01ABC.webp',
    isActive: true,
    sort: 1,
    minLevel: 10,
    location: 'A-01',
  };
  it('slug kichik harfga, bo‘sh matn → null', () => {
    const p = productInputSchema.parse(valid);
    expect(p.slug).toBe('anor-1l');
    expect(p.sku).toBeNull();
    expect(p.barcode).toBeNull();
  });
  it('noto‘g‘ri slug, ta’m, rasm kaliti, kasr hajm — rad', () => {
    for (const bad of [
      { slug: 'anor sharbati' },
      { flavor: 'banan' },
      { imageKey: '../etc/passwd' },
      { imageKey: 'products/a.gif' },
      { volumeMl: 1000.5 },
      { packSize: 0 },
    ]) {
      expect(productInputSchema.safeParse({ ...valid, ...bad }).success).toBe(false);
    }
  });
});

describe('priceListItemsUpdateSchema', () => {
  it('butun musbat narx yoki null; takror mahsulot — rad', () => {
    expect(
      priceListItemsUpdateSchema.safeParse({
        items: [
          { productId: 'a', packPrice: 150_000 },
          { productId: 'b', packPrice: null },
        ],
      }).success,
    ).toBe(true);
    expect(
      priceListItemsUpdateSchema.safeParse({ items: [{ productId: 'a', packPrice: 1.5 }] }).success,
    ).toBe(false);
    expect(
      priceListItemsUpdateSchema.safeParse({ items: [{ productId: 'a', packPrice: 0 }] }).success,
    ).toBe(false);
    expect(
      priceListItemsUpdateSchema.safeParse({
        items: [
          { productId: 'a', packPrice: 1 },
          { productId: 'a', packPrice: 2 },
        ],
      }).success,
    ).toBe(false);
  });
});
