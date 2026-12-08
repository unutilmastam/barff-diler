import { describe, expect, it } from 'vitest';
import {
  FINAL_STATUSES,
  ORDER_STATUSES,
  OrderStatus,
  ROLES,
  TRANSITIONS,
  TransitionError,
  allowedTransitions,
  assertTransition,
  canTransition,
  nextStatuses,
  requiresReason,
  type Role,
} from './index';

/**
 * Kutilgan ruxsatlar — docs/02 §3 dan qo'lda ko'chirilgan, TRANSITIONS jadvalidan MUSTAQIL.
 * Format: "FROM>TO:ROLE". Ro'yxatda yo'q har qanday (from, to, role) — taqiqlangan.
 */
const EXPECTED_ALLOWED = new Set([
  'NEW>CONFIRMED:ADMIN',
  'NEW>CONFIRMED:MANAGER',
  'NEW>REJECTED:ADMIN',
  'NEW>REJECTED:MANAGER',
  'NEW>CANCELLED:DEALER',
  'NEW>CANCELLED:ADMIN',
  'CONFIRMED>PICKING:WAREHOUSE',
  'CONFIRMED>CANCELLED:ADMIN',
  'PICKING>READY:WAREHOUSE',
  'PICKING>PICK_ISSUE:WAREHOUSE',
  'PICK_ISSUE>PICKING:ADMIN',
  'PICK_ISSUE>PICKING:MANAGER',
  'PICK_ISSUE>CANCELLED:ADMIN',
  'READY>ASSIGNED:ADMIN',
  'READY>ASSIGNED:MANAGER',
  'ASSIGNED>ASSIGNED:ADMIN',
  'ASSIGNED>ASSIGNED:MANAGER',
  'ASSIGNED>ACCEPTED:COURIER',
  'ASSIGNED>READY:ADMIN',
  'ASSIGNED>READY:MANAGER',
  'ACCEPTED>ON_THE_WAY:COURIER',
  'ON_THE_WAY>DELIVERED:COURIER',
  'ON_THE_WAY>FAILED:COURIER',
  'FAILED>READY:ADMIN',
  'FAILED>READY:MANAGER',
]);

const ALL_CASES: [OrderStatus, OrderStatus, Role][] = ORDER_STATUSES.flatMap((from) =>
  ORDER_STATUSES.flatMap((to) =>
    ROLES.map((role): [OrderStatus, OrderStatus, Role] => [from, to, role]),
  ),
);

const allowedCases = ALL_CASES.filter(([f, t, r]) => EXPECTED_ALLOWED.has(`${f}>${t}:${r}`));
const forbiddenCases = ALL_CASES.filter(([f, t, r]) => !EXPECTED_ALLOWED.has(`${f}>${t}:${r}`));

describe('holat mashinasi — ruxsat etilgan o‘tishlar', () => {
  it('jami 12 × 12 × 6 = 864 holat tekshiriladi', () => {
    expect(ALL_CASES).toHaveLength(864);
    expect(allowedCases).toHaveLength(EXPECTED_ALLOWED.size);
  });

  it.each(allowedCases)('%s → %s (%s) — ruxsat', (from, to, role) => {
    expect(canTransition(from, to, role)).toBe(true);
    expect(() => {
      assertTransition(from, to, role);
    }).not.toThrow();
    expect(allowedTransitions(from, role)).toContain(to);
  });
});

describe('holat mashinasi — taqiqlangan o‘tishlar', () => {
  it.each(forbiddenCases)('%s → %s (%s) — taqiq', (from, to, role) => {
    expect(canTransition(from, to, role)).toBe(false);
    expect(() => {
      assertTransition(from, to, role);
    }).toThrow(TransitionError);
    expect(allowedTransitions(from, role)).not.toContain(to);
  });
});

describe('holat mashinasi — qo‘shimcha', () => {
  it('yakuniy holatlardan chiqish yo‘q', () => {
    for (const s of FINAL_STATUSES) {
      expect(nextStatuses(s)).toEqual([]);
      for (const r of ROLES) expect(allowedTransitions(s, r)).toEqual([]);
    }
  });

  it('OWNER (direktor) hech narsani o‘zgartira olmaydi', () => {
    for (const s of ORDER_STATUSES) expect(allowedTransitions(s, 'OWNER')).toEqual([]);
  });

  it('jadvalda faqat mavjud holat va rollar', () => {
    for (const [from, targets] of Object.entries(TRANSITIONS)) {
      expect(ORDER_STATUSES).toContain(from);
      for (const [to, roles] of Object.entries(targets)) {
        expect(ORDER_STATUSES).toContain(to);
        for (const r of roles as readonly string[]) expect(ROLES).toContain(r);
      }
    }
  });

  it('xato kodi: mavjud emas va rolga taqiqlangan farqlanadi', () => {
    const invalid = (() => {
      try {
        assertTransition(OrderStatus.NEW, OrderStatus.DELIVERED, 'ADMIN');
      } catch (e) {
        return e;
      }
      return null;
    })();
    expect(invalid).toBeInstanceOf(TransitionError);
    expect((invalid as TransitionError).code).toBe('INVALID_TRANSITION');

    const forbidden = (() => {
      try {
        assertTransition(OrderStatus.NEW, OrderStatus.CONFIRMED, 'DEALER');
      } catch (e) {
        return e;
      }
      return null;
    })();
    expect((forbidden as TransitionError).code).toBe('FORBIDDEN_TRANSITION');
  });

  it('sabab majburiy: REJECTED va FAILED', () => {
    expect(ORDER_STATUSES.filter(requiresReason)).toEqual(['FAILED', 'REJECTED']);
  });

  it('har bir yakuniy bo‘lmagan holatga kirish yo‘li bor', () => {
    const reachable = new Set<OrderStatus>([OrderStatus.NEW]);
    for (const targets of Object.values(TRANSITIONS)) {
      for (const to of Object.keys(targets)) reachable.add(to as OrderStatus);
    }
    expect([...reachable].sort()).toEqual([...ORDER_STATUSES].sort());
  });
});
