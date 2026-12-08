import { describe, expect, it } from 'vitest';
import { API_PREFIX, ORDER_STATUSES, OrderStatus, ROLES, Role } from './index';

describe('Role', () => {
  it('docs/02 §1 dagi 6 ta rolni o‘z ichiga oladi', () => {
    expect(ROLES).toEqual(['DEALER', 'ADMIN', 'MANAGER', 'WAREHOUSE', 'COURIER', 'OWNER']);
  });

  it('kalit va qiymat bir xil', () => {
    for (const [key, value] of Object.entries(Role)) expect(key).toBe(value);
  });
});

describe('OrderStatus', () => {
  it('docs/02 §2 dagi 12 ta holatni o‘z ichiga oladi', () => {
    expect(ORDER_STATUSES).toHaveLength(12);
    expect(new Set(ORDER_STATUSES).size).toBe(12);
    expect(ORDER_STATUSES[0]).toBe(OrderStatus.NEW);
  });

  it('kalit va qiymat bir xil', () => {
    for (const [key, value] of Object.entries(OrderStatus)) expect(key).toBe(value);
  });
});

describe('API_PREFIX', () => {
  it('/api/v1', () => {
    expect(API_PREFIX).toBe('/api/v1');
  });
});
