// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { apiError, fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type { AdminOrderCard, AdminOrderDetail } from '@barff/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { definition } from '../definition';
import { EMPTY_FILTER, ordersPath } from './api';

const ID = '01ORD00000000000000000000A';

function card(over: Partial<AdminOrderCard> = {}): AdminOrderCard {
  return {
    id: ID,
    thumbs: [],
    number: 'B-000101',
    status: 'NEW',
    shopId: '01SHOP0000000000000000000A',
    shopName: 'MOCK Baraka market',
    total: 1_250_000,
    totalPacks: 5,
    paymentMethod: 'CASH',
    deliveryDate: '2026-12-10',
    deliverySlot: '09:00-13:00',
    createdAt: '2026-12-09T04:00:00.000Z',
    updatedAt: '2026-12-09T04:00:00.000Z',
    clientId: null,
    agent: { id: '01AGENT000000000000000000A', name: 'MOCK Bobur' },
    courier: null,
    paymentStatus: 'UNPAID',
    farFromShop: true,
    lastEvent: {
      to: 'NEW',
      actorName: 'MOCK Bobur',
      actorRole: 'AGENT',
      at: '2026-12-09T04:31:00.000Z',
    },
    version: 1,
    ...over,
  };
}

function detail(over: Partial<AdminOrderDetail['order']> = {}): AdminOrderDetail {
  const c = card();
  return {
    order: {
      ...c,
      shop: {
        id: c.shopId,
        name: c.shopName,
        ownerFullName: 'MOCK Anvar',
        ownerPhone: '+998901234567',
        addressText: 'MOCK Chilonzor 1',
        lat: null,
        lng: null,
      },
      items: [
        {
          productId: '01PROD0000000000000000000A',
          name: { uz: 'MOCK Qulupnay', ru: 'MOCK Клубника' },
          slug: 'qulupnay',
          volumeMl: 500,
          measureUnit: 'ml',
          imageUrl: '/x.webp',
          qtyPacks: 5,
          qtyLoose: 0,
          packSize: 12,
          unitPrice: 250_000,
          lineTotal: 1_250_000,
          pickedQty: null,
          pickedLoose: null,
          pickNote: null,
        },
      ],
      events: [
        {
          from: null,
          to: 'NEW',
          actorName: 'MOCK Bobur',
          actorRole: 'AGENT',
          note: null,
          meta: null,
          at: c.createdAt,
        },
      ],
      subtotal: 1_250_000,
      discount: 0,
      comment: null,
      rejectReason: null,
      agentName: 'MOCK Bobur',
      courier: null,
      offlineCreatedAt: null,
      receiptCode: null,
      allowedTransitions: ['CONFIRMED', 'REJECTED', 'CANCELLED'],
      canEdit: true,
      priceChanges: [],
      ...over,
    },
    shop: {
      debt: 0,
      creditLimit: 0,
      creditAvailable: 0,
      ordersCount: 3,
      extraPhone: null,
      landmark: null,
      status: 'ACTIVE',
    },
    agent: { id: '01AGENT000000000000000000A', name: 'MOCK Bobur', phone: '+998901112233' },
    distanceM: 850,
    farFromShop: true,
    adminNote: null,
    stock: [
      {
        productId: '01PROD0000000000000000000A',
        onHand: 24,
        reserved: 0,
        available: 24,
        heldByOrder: 0,
      },
    ],
    editable: true,
    canForce: true,
    requireAdminConfirmation: false,
  };
}

function start(path: string) {
  window.history.replaceState(null, '', path);
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

const LIST = ordersPath(EMPTY_FILTER);

describe('Admin buyurtmalar (B11)', () => {
  // Sekin CI: lazy sahifalar birinchi marta tayyorlanishi (transform) 10 s dan oshadi —
  // birinchi test kutish vaqtiga kirmasin.
  beforeAll(async () => {
    await Promise.all([import('./OrdersPage'), import('./OrderDetailPage')]);
  }, 60_000);

  it('Kanban: karta ustunda, "kim harakat qildi" va "uzoqda" belgisi', async () => {
    mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      [`GET ${LIST}`]: () =>
        json({ items: [card()], total: 1, page: 1, agents: [], couriers: [], serverTime: '' }),
    });
    start('/orders');
    // Sekin CI: birinchi chizish (lazy sahifa) 1 s dan uzoq bo'lishi mumkin.
    const cards = await screen.findAllByText('B-000101', undefined, { timeout: 10_000 });
    expect(cards.length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Agent oldi — Bobur/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Magazindan uzoqda').length).toBeGreaterThan(0);
  });

  it("Bo'sh holat", async () => {
    mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      [`GET ${LIST}`]: () =>
        json({ items: [], total: 0, page: 1, agents: [], couriers: [], serverTime: '' }),
    });
    start('/orders');
    expect(await screen.findByText("Buyurtma yo'q")).toBeTruthy();
  });

  it('Tafsilot: qoldiq yetmaydi → ogohlantirish → "Baribir tasdiqlash" (allowShortage)', async () => {
    let attempts = 0;
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      [`GET /admin/orders/${ID}`]: () => json(detail()),
      [`POST /orders/${ID}/transition`]: () => {
        attempts += 1;
        return attempts === 1
          ? apiError(409, 'STOCK_NOT_ENOUGH', 'stock', {
              lines: [
                {
                  productId: '01PROD0000000000000000000A',
                  name: 'MOCK Qulupnay',
                  need: 60,
                  available: 24,
                  packSize: 12,
                },
              ],
            })
          : json(detail({ status: 'CONFIRMED' }).order);
      },
    });
    start(`/orders/${ID}`);
    expect(await screen.findByText('Yetmaydi: 2 blok bor')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tasdiqlash' }));
    expect(await screen.findByText("Omborda yetarli qoldiq yo'q")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Baribir tasdiqlash' }));
    await waitFor(() => {
      expect(attempts).toBe(2);
    });
    const posts = api.calls.filter((c) => c.path.endsWith('/transition'));
    expect(posts[0]?.headers.get('If-Match')).toBe('1');
    expect(posts[1]?.body).toMatchObject({ to: 'CONFIRMED', allowShortage: true });
  });

  it('Tafsilot: boshqa xodim o‘zgartirgan (409) — xabar', async () => {
    mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      [`GET /admin/orders/${ID}`]: () => json(detail()),
      [`POST /orders/${ID}/transition`]: () => apiError(409, 'VERSION_CONFLICT'),
    });
    start(`/orders/${ID}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Tasdiqlash' }));
    expect(await screen.findByText(/boshqa xodim o'zgartirdi/)).toBeTruthy();
  });

  it('Tafsilot: topilmadi', async () => {
    mockApi({ ...signedInRoutes(fakeUser('ADMIN')) });
    start(`/orders/${ID}`);
    expect(await screen.findByText('Buyurtma topilmadi')).toBeTruthy();
  });

  it('B100: yetkazilmadi — aniq sabab, kuryer izohi, ro‘yxat; qayta yuborish va bekor qilish', async () => {
    const failure = {
      reason: 'CLOSED' as const,
      note: 'Eshik qulf',
      courierName: 'MOCK Kuryer',
      at: '2026-12-22T12:05:00.000Z',
      rescheduledTo: null,
      rescheduledBy: null,
      canReschedule: true,
    };
    const failed = detail({
      status: 'FAILED',
      failure,
      paidAmount: 50_000,
      allowedTransitions: ['CANCELLED'],
      events: [
        {
          from: 'ON_THE_WAY',
          to: 'FAILED',
          actorName: 'MOCK Kuryer',
          actorRole: 'COURIER',
          note: 'Eshik qulf',
          meta: { failReason: 'CLOSED' },
          at: failure.at,
        },
      ],
    });
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /orders/failed': () =>
        json({
          items: [
            {
              id: ID,
              number: 'B-000101',
              invoiceNo: 4,
              shopName: 'MOCK Husin market',
              shopPhone: '+998901234567',
              agentName: 'Bobur',
              total: 687_000,
              deliveryDate: '2026-12-22',
              failure,
            },
          ],
        }),
      [`GET ${LIST}`]: () =>
        json({ items: [], total: 0, page: 1, agents: [], couriers: [], serverTime: '' }),
      [`GET /admin/orders/${ID}`]: () => json(failed),
      [`POST /orders/${ID}/reschedule`]: () =>
        json({
          ...failed.order,
          failure: { ...failure, rescheduledTo: '2026-12-23', rescheduledBy: 'BARFF ADMIN' },
        }),
    });
    start('/orders');
    expect(await screen.findByText('Yetkazilmaganlar: 1 ta')).toBeTruthy();
    expect(screen.getByText('MOCK Husin market')).toBeTruthy();
    expect(screen.getByText('Magazin yopiq edi')).toBeTruthy();

    window.history.replaceState(null, '', `/orders/${ID}`);
    fireEvent.click(screen.getByText('MOCK Husin market'));
    expect(await screen.findByRole('heading', { name: 'Yetkazilmadi' })).toBeTruthy();
    expect(screen.getAllByText('Magazin yopiq edi').length).toBeGreaterThan(0);
    expect(screen.getByText(/Eshik qulf/, { selector: 'span' })).toBeTruthy();

    // Bekor qilish — nima bo'lishi tushuntiriladi (qoldiq qaytadi, moliyaga yozilmaydi).
    fireEvent.click(screen.getByRole('button', { name: 'Bekor qilish' }));
    expect(await screen.findByText(/Mahsulotlar omborga \(qoldiqqa\) qaytadi/)).toBeTruthy();
    // B101: oldindan olingan pul — ogohlantirish.
    expect(screen.getByTestId('prepaid-warning').textContent).toMatch(/oldindan 50 000/);
    fireEvent.click(screen.getByRole('button', { name: 'Orqaga' }));

    fireEvent.click(screen.getByRole('button', { name: 'Qayta yuborish' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ertaga' }));
    fireEvent.click(screen.getByRole('button', { name: /ga yuborish$/ }));
    await waitFor(() => {
      expect(api.calls.some((c) => c.path.endsWith('/reschedule'))).toBe(true);
    });
    const post = api.calls.find((c) => c.path.endsWith('/reschedule'));
    expect((post?.body as { deliveryDate?: string } | undefined)?.deliveryDate).toMatch(
      /^\d{4}-\d{2}-\d{2}$/,
    );
  });
});
