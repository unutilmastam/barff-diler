import { describe, expect, it } from 'vitest';
import { dayLabel, homeDate } from './date';

describe('homeDate', () => {
  // 2026-12-08T20:30Z — Toshkentda 9-dekabr, chorshanba 01:30
  const at = new Date('2026-12-08T20:30:00Z');
  it('uz / uz-Cyrl — Toshkent vaqti bilan', () => {
    expect(homeDate(at, 'uz')).toBe('Chorshanba, 9-dekabr');
    expect(homeDate(at, 'uz-Cyrl')).toBe('Чоршанба, 9-декабр');
  });
  it('ru — Intl', () => {
    expect(homeDate(at, 'ru')).toMatch(/^Среда, 9 декабря$/);
  });
  it('dayLabel — kalendar kuni', () => {
    expect(dayLabel('2026-12-10', 'uz')).toBe('Payshanba, 10-dekabr');
    expect(dayLabel('2027-01-01', 'uz-Cyrl')).toBe('Жума, 1-январ');
  });
});
