// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type { FinanceOverview, Payment } from '@barff/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from '../definition';
import { defaultPeriod } from './format';

const p = defaultPeriod();
const range = `from=${p.from}&to=${p.to}`;

const OVERVIEW: FinanceOverview = {
  from: p.from,
  to: p.to,
  kpi: {
    revenue: 12_500_000,
    paid: 9_000_000,
    debtTotal: 3_500_000,
    overdueDebt: 400_000,
    cashOnHand: 2_000_000,
    courierHolding: 350_000,
    net: null,
  },
  series: [{ date: p.to, revenue: 12_500_000, paid: 9_000_000, receivable: 3_500_000 }],
  aging: [
    { bucket: '0-7', amount: 3_100_000, shops: 3 },
    { bucket: '8-30', amount: 400_000, shops: 1 },
    { bucket: '31-60', amount: 0, shops: 0 },
    { bucket: '60+', amount: 0, shops: 0 },
  ],
  methods: [
    { method: 'CASH', amount: 7_000_000 },
    { method: 'TRANSFER', amount: 2_000_000 },
    { method: 'ONLINE', amount: 0 },
  ],
  topDebtors: [
    { shopId: '01J0000000000000000000SHOP', shopName: 'MOCK Mehrob market', debt: 1_200_000 },
  ],
};

const PAYMENT: Payment = {
  id: 7,
  shopId: '01J0000000000000000000SHOP',
  shopName: 'MOCK Mehrob market',
  amount: 500_000,
  method: 'CASH',
  accountName: 'Asosiy naqd kassa',
  orders: ['261201-0001'],
  note: null,
  createdByName: 'MOCK Buxgalter',
  createdAt: '2026-12-01T06:00:00.000Z',
  viaCourier: false,
  reversed: false,
  reverseReason: null,
};

function start() {
  window.history.replaceState(null, '', '/finance');
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

const routes = (role: 'ADMIN' | 'MANAGER' | 'OWNER') => ({
  ...signedInRoutes(fakeUser(role)),
  'GET /notifications?limit=1': () => json({ items: [], unread: 0 }),
  [`GET /admin/finance/overview?${range}`]: () => json(OVERVIEW),
  [`GET /admin/payments?${range}&limit=200`]: () =>
    json({ items: [PAYMENT], nextBefore: null, total: 500_000 }),
});

describe('Admin → Moliya (B17)', () => {
  it('ADMIN: 8 bo‘lim, umumiy KPI; to‘lovlarda storno tugmasi', async () => {
    mockApi(routes('ADMIN'));
    start();
    expect(await screen.findByText('Umumiy qarz')).toBeTruthy();
    expect(screen.getByText('Tannarx kiritilmagan')).toBeTruthy();
    expect(screen.getByText('Eng katta qarzdorlar')).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(8);
    fireEvent.mouseDown(screen.getByRole('tab', { name: /To'lovlar/ }));
    const list = await screen.findAllByText('MOCK Mehrob market');
    expect(list.length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Storno qilish' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: "To'lov qabul qilish" })).toBeTruthy();
  });

  it('MANAGER: faqat To‘lovlar va Qarzdorlar; storno yo‘q', async () => {
    mockApi(routes('MANAGER'));
    start();
    const tablist = await screen.findByRole('tablist');
    const tabs = within(tablist).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(["To'lovlar", 'Qarzdorlar']);
    expect((await screen.findAllByText('MOCK Mehrob market')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Storno qilish' })).toBeNull();
    expect(screen.getByRole('button', { name: "To'lov qabul qilish" })).toBeTruthy();
  });

  it('OWNER: ko‘radi, lekin to‘lov qabul qila olmaydi', async () => {
    mockApi(routes('OWNER'));
    start();
    fireEvent.mouseDown(await screen.findByRole('tab', { name: /To'lovlar/ }));
    expect((await screen.findAllByText('MOCK Mehrob market')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: "To'lov qabul qilish" })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Storno qilish' })).toBeNull();
  });
});
