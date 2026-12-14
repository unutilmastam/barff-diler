import { describe, expect, it } from 'vitest';
import { compactMoney, deltaPercent, orderTime, shortWeekday } from './format';

describe('B41: bosh sahifa formatlari', () => {
  it('ixcham summa', () => {
    expect(compactMoney(12_500_000, 'uz')).toBe('12.5M');
    expect(compactMoney(782_000, 'uz')).toBe('782K');
    expect(compactMoney(12_500_000, 'ru')).toBe('12,5M');
    expect(compactMoney(950, 'uz')).toBe('950');
  });
  it("o'sish foizi", () => {
    expect(deltaPercent(12_500_000, 10_600_000)).toBe(18);
    expect(deltaPercent(5, 0)).toBeNull();
    expect(deltaPercent(5, 10)).toBe(-50);
  });
  it('buyurtma vaqti (Toshkent) va hafta kuni', () => {
    expect(orderTime('2026-12-14T11:45:00.000Z')).toBe('14.12, 16:45');
    expect(shortWeekday('2026-12-14', 'uz')).toBe('Dush 14');
    expect(shortWeekday('2026-12-13', 'ru')).toBe('Вс 13');
  });
});
