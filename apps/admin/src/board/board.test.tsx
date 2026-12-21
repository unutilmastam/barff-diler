// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type {
  ActivitySummary,
  AdminShopDetail,
  Dashboard,
  MapShop,
  ReportView,
  ShopRequest,
} from '@barff/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from '../definition';
import { defaultPeriod } from '../finance/format';

const p = defaultPeriod();
const range = `from=${p.from}&to=${p.to}`;
const SHOP_ID = '01J0000000000000000000SHOP';
const AGENT_ID = '01J000000000000000000AGENT';

const DASHBOARD: Dashboard = {
  days: 7,
  kpi: {
    newOrders: 3,
    inWarehouse: 5,
    onTheWay: 2,
    todayOrders: 9,
    todaySales: 4_500_000,
    todayDelivered: 2_000_000,
    debtTotal: 1_200_000,
    activeShops: 14,
  },
  series: [{ date: p.to, sales: 4_500_000, delivered: 2_000_000 }],
  topShops: [{ id: SHOP_ID, name: 'MOCK Mehrob market', orders: 4, total: 3_000_000 }],
  topProducts: [
    {
      id: 'P1',
      name: 'MOCK Granat 1 L',
      flavor: 'granat',
      imageUrl: '',
      packs: 12,
      total: 1_800_000,
    },
  ],
  attention: [
    {
      kind: 'NEW_STALE',
      id: '01J00000000000000000000ORD',
      title: '261210-0001 — MOCK Mehrob market',
      subtitle: '',
      at: '2026-12-10T04:00:00.000Z',
    },
  ],
  map: { total: 2, noLocation: 1, points: [{ id: SHOP_ID, lat: 38.27, lng: 67.9, tone: 'ok' }] },
};

const shop = (over: Partial<MapShop> = {}): MapShop => ({
  id: SHOP_ID,
  name: 'MOCK Mehrob market',
  ownerFullName: 'MOCK Aliyev Sardor',
  phone: '+998901234567',
  addressText: 'MOCK Termiz, Navoiy 1',
  landmark: null,
  region: 'Surxondaryo',
  district: 'Termiz',
  lat: 38.27,
  lng: 67.9,
  status: 'ACTIVE',
  tone: 'ok',
  debt: 0,
  creditLimit: 5_000_000,
  creditBlocked: false,
  monthlyVolume: 4_000_000,
  sizeLevel: 2,
  sleeping: false,
  lastOrderAt: '2026-12-09T05:00:00.000Z',
  createdAt: '2026-10-01T05:00:00.000Z',
  priceListId: 1,
  priceListName: 'Ulgurji',
  agentId: AGENT_ID,
  agentName: 'MOCK Agent Bek',
  createdById: AGENT_ID,
  createdByName: 'MOCK Agent Bek',
  ...over,
});

const DETAIL: AdminShopDetail = {
  shop: {
    ...shop({ tone: 'debt', debt: 700_000 }),
    inn: null,
    extraPhone: null,
    photoUrl: null,
    ownerPhotoUrl: null,
    minOrderAmount: null,
    notes: 'MOCK izoh',
    assignedAgentId: AGENT_ID,
  },
  stats: { orders: 12, delivered: 9_000_000, avgCheck: 750_000 },
  recentOrders: [],
};

const REQUEST: ShopRequest = {
  id: '01J000000000000000000REQ1',
  shopId: SHOP_ID,
  shopName: 'MOCK Mehrob market',
  requestedBy: 'MOCK Agent Bek',
  createdAt: '2026-12-09T05:00:00.000Z',
  changes: [{ field: 'Telefon', from: '+998901234567', to: '+998907654321' }],
};

const SUMMARY: ActivitySummary = {
  from: p.from,
  to: p.to,
  totals: {
    orders: 9,
    amount: 4_500_000,
    newShops: 1,
    pickedPacks: 40,
    delivered: 7,
    failed: 1,
    cashCollected: 1_500_000,
    distanceKm: 42.5,
  },
  users: [
    {
      id: AGENT_ID,
      name: 'MOCK Agent Bek',
      role: 'AGENT',
      group: 'AGENT',
      avatarUrl: null,
      firstAt: '2026-12-10T04:00:00.000Z',
      lastAt: '2026-12-10T10:00:00.000Z',
      hours: Array.from({ length: 24 }, (_, i) => (i === 9 ? 3 : 0)),
      actions: 5,
      metrics: { orders: 4, amount: 2_000_000, farFromShop: 1 },
    },
  ],
};

const REPORT: ReportView = {
  title: 'Sotuv — magazinlar',
  subtitle: `${p.from} — ${p.to}`,
  columns: [
    { title: 'Magazin', align: 'left' },
    { title: 'Summa', align: 'right' },
  ],
  money: [1],
  rows: [['MOCK Mehrob market', 3_000_000]],
  totals: ['Jami', 3_000_000],
};

function start(path: string) {
  window.history.replaceState(null, '', path);
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

const base = (role: 'ADMIN' | 'MANAGER' | 'OWNER' | 'ACCOUNTANT') => ({
  ...signedInRoutes(fakeUser(role)),
  'GET /notifications?limit=1': () => json({ items: [], unread: 0 }),
});

describe('Admin boshqaruv (B18)', () => {
  it('bosh sahifa: KPI, diqqat talab, top magazin va mahsulot', async () => {
    mockApi({ ...base('ADMIN'), 'GET /admin/dashboard?days=7': () => json(DASHBOARD) });
    start('/');
    expect(
      (await screen.findAllByText('Yangi buyurtmalar', undefined, { timeout: 25_000 })).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText('Faol buyurtmalar holati')).toBeTruthy();
    expect(screen.getByText(/30 daqiqadan beri olinmagan/)).toBeTruthy();
    expect(screen.getByText('MOCK Granat 1 L')).toBeTruthy();
    expect(screen.getAllByText(/MOCK Mehrob market/).length).toBeGreaterThan(0);
    expect(screen.getByText('Lokatsiyasiz: 1 ta')).toBeTruthy();
    // CI runneri sekin: birinchi sovuq yuklanish (lazy sahifa + grafik) 10 s dan oshishi mumkin.
  }, 40_000);

  it('xarita: holat belgilari va lokatsiyasiz magazinlar', async () => {
    mockApi({
      ...base('MANAGER'),
      'GET /admin/shops/map': () =>
        json({
          items: [
            shop(),
            shop({ id: 'S2', name: 'MOCK Qarzdor', tone: 'overdue', debt: 900_000 }),
            shop({ id: 'S3', name: 'MOCK Joysiz', lat: null, lng: null, tone: 'new' }),
          ],
          sleepDays: 14,
          factory: null,
        }),
    });
    start('/map');
    expect(await screen.findByText('Magazinlar xaritasi')).toBeTruthy();
    expect(await screen.findByText(/3 \/ 3 ta magazin/)).toBeTruthy();
    expect(screen.getByText(/Muddati o'tgan qarz · 1/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lokatsiyasiz: 1 ta' }));
    expect(await screen.findByText('MOCK Joysiz')).toBeTruthy();
  });

  it("magazinlar: o'zgartirish so'rovini tasdiqlash", async () => {
    const api = mockApi({
      ...base('ADMIN'),
      'GET /admin/shops/requests': () => json({ items: [REQUEST] }),
      'GET /admin/shops?page=1': () =>
        json({ items: [], total: 0, page: 1, pageSize: 50, pendingRequests: 1 }),
      [`POST /admin/shops/requests/${REQUEST.id}`]: () => new Response(null, { status: 204 }),
    });
    start('/shops');
    fireEvent.mouseDown(await screen.findByRole('tab', { name: /So'rovlar/ }));
    expect(await screen.findByText('+998907654321', { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tasdiqlash' }));
    await waitFor(() => {
      expect(api.calls.find((c) => c.path.startsWith('/admin/shops/requests/'))?.body).toEqual({
        decision: 'APPROVE',
      });
    });
  });

  it('direktor: magazin profili faqat ko‘rish', async () => {
    mockApi({ ...base('OWNER'), [`GET /admin/shops/${SHOP_ID}`]: () => json(DETAIL) });
    start(`/shops/${SHOP_ID}`);
    expect(await screen.findByText("Sizda faqat ko'rish huquqi bor.")).toBeTruthy();
    expect(screen.getByText('MOCK izoh')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Saqlash' })).toBeNull();
  });

  it('B67: admin magazinni o‘chiradi — tasdiqlash oynasi, DELETE, ro‘yxatga qaytadi', async () => {
    const api = mockApi({
      ...base('ADMIN'),
      [`GET /admin/shops/${SHOP_ID}`]: () =>
        json({ ...DETAIL, shop: { ...DETAIL.shop, ownerPhotoUrl: '/api/v1/files/shops/o.webp' } }),
      [`DELETE /admin/shops/${SHOP_ID}`]: () => new Response(null, { status: 204 }),
      'GET /admin/shops?page=1': () =>
        json({ items: [], total: 0, page: 1, pageSize: 50, pendingRequests: 0 }),
      'GET /admin/shops/requests': () => json({ items: [] }),
    });
    start(`/shops/${SHOP_ID}`);
    expect(await screen.findByRole('img', { name: 'Egasining rasmi' })).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: "Magazinni o'chirish" }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: "Magazinni o'chirish" }));
    await waitFor(() => {
      expect(api.calls.some((c) => c.method === 'DELETE')).toBe(true);
    });
    await waitFor(() => {
      expect(window.location.pathname).toBe('/shops');
    });
  });

  it('direktor: o‘chirish tugmasi yo‘q', async () => {
    mockApi({ ...base('OWNER'), [`GET /admin/shops/${SHOP_ID}`]: () => json(DETAIL) });
    start(`/shops/${SHOP_ID}`);
    expect(await screen.findByText("Sizda faqat ko'rish huquqi bor.")).toBeTruthy();
    expect(screen.queryByRole('button', { name: "Magazinni o'chirish" })).toBeNull();
  });

  it('faoliyat: xodim kartasi ko‘rsatkichlari', async () => {
    mockApi({
      ...base('ADMIN'),
      [`GET /admin/activity/summary?${range}`]: () => json(SUMMARY),
    });
    start('/activity');
    expect(await screen.findByText('MOCK Agent Bek')).toBeTruthy();
    expect(screen.getByText('Magazindan uzoqda')).toBeTruthy();
    expect(screen.getByText('5 harakat')).toBeTruthy();
  });

  it('hisobotlar: buxgalter jadvalni ko‘radi', async () => {
    mockApi({
      ...base('ACCOUNTANT'),
      [`GET /admin/reports/sales-daily?${range}`]: () => json(REPORT),
    });
    start('/reports');
    expect(await screen.findByText('Sotuv — magazinlar')).toBeTruthy();
    expect(screen.getByText('Jami')).toBeTruthy();
  });
});
