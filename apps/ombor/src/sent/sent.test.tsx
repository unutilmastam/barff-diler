// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type { OrderDetail, WarehouseSentCard, WarehouseSentList } from '@barff/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from '../definition';

const ID = '01ORD00000000000000000000S';

function start(path: string) {
  window.history.replaceState(null, '', path);
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

function card(over: Partial<WarehouseSentCard> = {}): WarehouseSentCard {
  return {
    id: ID,
    number: 'B-000201',
    status: 'DELIVERED',
    shopName: 'MOCK Baraka market',
    addressText: 'MOCK Chilonzor 1',
    total: 1_250_000,
    totalPacks: 12,
    courier: {
      id: '01COUR0000000000000000000A',
      name: 'MOCK Kuryer Sardor',
      phone: '+998901112203',
      vehicle: '01 A 123 EA',
      avatarUrl: null,
    },
    assignedAt: '2026-12-14T05:00:00.000Z',
    departedAt: '2026-12-14T05:30:00.000Z',
    deliveredAt: '2026-12-14T06:10:00.000Z',
    hasProof: true,
    ...over,
  };
}

const list = (items: WarehouseSentCard[]): WarehouseSentList => ({
  items,
  total: items.length,
  page: 1,
});

const detail: OrderDetail = {
  id: ID,
  number: 'B-000201',
  status: 'DELIVERED',
  shopId: '01SHOP0000000000000000000A',
  shopName: 'MOCK Baraka market',
  total: 1_250_000,
  totalPacks: 12,
  paymentMethod: 'CASH',
  deliveryDate: '2026-12-14',
  deliverySlot: '09:00-13:00',
  createdAt: '2026-12-14T03:00:00.000Z',
  updatedAt: '2026-12-14T06:10:00.000Z',
  clientId: null,
  thumbs: [],
  shop: {
    id: '01SHOP0000000000000000000A',
    name: 'MOCK Baraka market',
    ownerFullName: 'MOCK Egasi',
    ownerPhone: '+998901112299',
    addressText: 'MOCK Chilonzor 1',
    lat: 41.3,
    lng: 69.2,
  },
  items: [],
  events: [
    {
      from: 'ON_THE_WAY',
      to: 'DELIVERED',
      actorName: 'MOCK Kuryer Sardor',
      actorRole: 'COURIER',
      note: null,
      meta: null,
      at: '2026-12-14T06:10:00.000Z',
    },
  ],
  subtotal: 1_250_000,
  discount: 0,
  paymentStatus: 'PAID',
  comment: null,
  rejectReason: null,
  agentName: 'MOCK Agent',
  courier: {
    name: 'MOCK Kuryer Sardor',
    phone: '+998901112203',
    vehicle: '01 A 123 EA',
    avatarUrl: null,
  },
  offlineCreatedAt: null,
  receiptCode: null,
  version: 5,
  allowedTransitions: [],
  canEdit: false,
  priceChanges: [],
  deliveryProof: {
    photoUrl: '/api/v1/files/proofs/01PROOF00000000000000000AA.webp',
    signatureUrl: null,
    receivedBy: null,
    at: '2026-12-14T06:10:00.000Z',
  },
};

describe('B51: Ombor → Yuborilganlar', () => {
  it('bo‘limlar, kuryer (raqam, qo‘ng‘iroq), tafsilot — rasm va hujjatlar', async () => {
    const { calls } = mockApi({
      ...signedInRoutes(fakeUser('WAREHOUSE')),
      'GET /warehouse/sent?tab=active&limit=50': () => json(list([])),
      'GET /warehouse/sent?tab=delivered&limit=50': () => json(list([card()])),
      [`GET /orders/${ID}`]: () => json(detail),
      [`GET /orders/${ID}/receipts`]: () => json({ items: [] }),
    });
    start('/sent');
    expect(await screen.findByText("Hozir kuryerda buyurtma yo'q")).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: 'Yetkazildi' }));
    const el = await screen.findByText('MOCK Baraka market');
    const article = el.closest('article');
    if (!article) throw new Error('karta topilmadi');
    const c = within(article);
    expect(c.getByText('MOCK Kuryer Sardor')).toBeTruthy();
    expect(c.getByRole('img', { name: '01 A 123 EA' })).toBeTruthy();
    expect(c.getByRole('link', { name: /Qo'ng'iroq/ }).getAttribute('href')).toBe(
      'tel:+998901112203',
    );
    expect(c.getByText('Rasm/imzo')).toBeTruthy();

    const [open] = c.getAllByRole('link', { name: "Batafsil ko'rish" });
    if (!open) throw new Error('havola topilmadi');
    fireEvent.click(open);
    expect(await screen.findByRole('heading', { name: 'Holatlar tarixi' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Yetkazish dalili' })).toBeTruthy();
    await waitFor(() => {
      expect(calls.some((x) => x.path === `/orders/${ID}/receipts`)).toBe(true);
    });
  });
});
