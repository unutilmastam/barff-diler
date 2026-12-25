// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { apiError, fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type {
  CourierCash,
  CourierHistory,
  CourierTask,
  CourierTaskDetail,
  CourierTasks,
} from '@barff/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { definition } from '../definition';

const ID = '01ORD00000000000000000000A';
const P1 = '01PROD0000000000000000000A';
const P2 = '01PROD0000000000000000000B';

function task(over: Partial<CourierTask> = {}): CourierTask {
  return {
    id: ID,
    thumbs: [],
    number: 'B-000101',
    status: 'ASSIGNED',
    shopName: 'MOCK Baraka market',
    ownerFullName: 'MOCK Aziz',
    ownerPhone: '+998901234567',
    addressText: 'MOCK Chilonzor 1',
    landmark: 'MOCK maktab yonida',
    lat: 41.3,
    lng: 69.2,
    deliveryDate: '2026-12-09',
    deliverySlot: '09:00-13:00',
    late: false,
    paymentMethod: 'CASH',
    paymentStatus: 'UNPAID',
    total: 1_250_000,
    cashToCollect: 1_250_000,
    totalPacks: 8,
    totalPieces: 96,
    weightKg: 104,
    agentName: 'MOCK Bobur',
    agentPhone: '+998907654321',
    comment: 'Darvoza orqa tomonda',
    version: 4,
    ...over,
  };
}

function tasks(items: CourierTask[], over: Partial<CourierTasks> = {}): CourierTasks {
  return {
    items,
    courierStatus: 'FREE',
    trackingConsent: true,
    config: {
      acceptIsDeparture: false,
      signatureMode: 'optional',
      photoRequired: false,
      receiptEnabled: false,
    },
    cashOnHand: 0,
    serverTime: '2026-12-09T05:00:00.000Z',
    week: [],
    ...over,
  };
}

function detail(over: Partial<CourierTaskDetail> = {}): CourierTaskDetail {
  return {
    ...task(),
    items: [
      {
        productId: P1,
        name: 'MOCK Anor',
        volumeMl: 1000,
        measureUnit: 'ml',
        imageUrl: '/a.webp',
        qtyPacks: 5,
        qtyLoose: 0,
        packSize: 12,
        unitPrice: 150_000,
      },
      {
        productId: P2,
        name: 'MOCK Olma',
        volumeMl: 1000,
        measureUnit: 'ml',
        imageUrl: '/b.webp',
        qtyPacks: 3,
        qtyLoose: 0,
        packSize: 12,
        unitPrice: 166_667,
      },
    ],
    allowedTransitions: ['ACCEPTED'],
    deliveredAt: null,
    cashCollected: null,
    failReason: null,
    ...over,
  };
}

function start(path = '/') {
  window.history.replaceState(null, '', path);
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

const transitions = (api: ReturnType<typeof mockApi>) =>
  api.calls.filter((c) => c.path === `/orders/${ID}/transition`);

afterEach(() => {
  localStorage.clear();
});

describe('Kuryer — topshiriqlar', () => {
  it('B31 bosh sahifa: 3 ko‘rsatkich, maqsad, yangi buyurtma; ro‘yxat — Buyurtmalar', async () => {
    mockApi({
      ...signedInRoutes(fakeUser('COURIER')),
      'GET /courier/orders': () =>
        json(
          tasks([task({ late: true })], {
            cashOnHand: 300_000,
            week: [
              { date: '2026-12-08', delivered: 3, cash: 1_000_000 },
              { date: '2026-12-09', delivered: 2, cash: 900_000 },
            ],
          }),
        ),
    });
    start();
    const stats = await screen.findByTestId('courier-stats');
    // Bugungi: 2 yetkazilgan + 1 faol = 3; jarayonda 0
    expect(stats.textContent).toContain('Bugungi buyurtmalar');
    expect(stats.textContent).toContain('3');
    expect(screen.getByTestId('goal-card').textContent).toContain('3 ta buyurtma');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('2');
    const card = screen.getByTestId('order-card');
    expect(card.textContent).toContain('MOCK Baraka market');
    expect(card.textContent).toContain('1 250 000');
    expect(screen.getByRole('heading', { name: 'Yangi buyurtma' })).toBeTruthy();
    // Sarlavhada «Ish / Dam» (qo'ng'iroqcha oldida) va avatar
    expect(await screen.findByRole('switch', { name: 'Holatim' })).toBeTruthy();
    // Avatar (sarlavha) va pastki panel — ikkalasi Sozlamalarga.
    // Avatar foydalanuvchi profili kelgach chiqadi — sekin CI'da kutamiz.
    await waitFor(() => {
      expect(screen.getAllByRole('link', { name: 'Sozlamalar' })).toHaveLength(2);
    });
  });

  it('B31 Buyurtmalar: karta — do‘kon, katta naqd bloki, yuk', async () => {
    mockApi({
      ...signedInRoutes(fakeUser('COURIER')),
      'GET /courier/orders': () => json(tasks([task({ late: true })], { cashOnHand: 300_000 })),
    });
    start('/orders');
    expect(await screen.findByText('MOCK Baraka market')).toBeTruthy();
    expect(screen.getByText('Olinadigan naqd')).toBeTruthy();
    expect(screen.getAllByText(/1 250 000/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Kechikmoqda/)).toBeTruthy();
    expect(screen.getByText(/8 blok/)).toBeTruthy();
  });

  it('B31 «Qabul qilish» va «Rad etish» (ASSIGNED → READY, tasdiq bilan)', async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('COURIER')),
      'GET /courier/orders': () => json(tasks([task()])),
      [`POST /orders/${ID}/transition`]: () => json({}),
    });
    start();
    const accept = await screen.findByRole('button', { name: 'Qabul qilish' });
    fireEvent.click(accept);
    await waitFor(() => {
      expect(transitions(api)).toHaveLength(1);
    });
    expect(transitions(api)[0]?.body).toMatchObject({ to: 'ACCEPTED' });
    fireEvent.click(screen.getByRole('button', { name: 'Rad etish' }));
    expect(await screen.findByText('Buyurtmani rad etasizmi?')).toBeTruthy();
    const dialog = screen.getByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rad etish' }));
    await waitFor(() => {
      expect(transitions(api)).toHaveLength(2);
    });
    expect(transitions(api)[1]?.body).toEqual({ to: 'READY' });
  });

  it('bo‘sh — empty state; xato — qayta urinish', async () => {
    let fail = true;
    mockApi({
      ...signedInRoutes(fakeUser('COURIER')),
      'GET /courier/orders': () => (fail ? apiError(500, 'INTERNAL', 'x') : json(tasks([]))),
    });
    start('/orders');
    expect(await screen.findByText("Topshiriqlarni yuklab bo'lmadi")).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: /Qayta/ }));
    expect(await screen.findByText("Hozircha topshiriq yo'q")).toBeTruthy();
  });

  it('Dam rejimi: PATCH /courier/status', async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('COURIER')),
      'GET /courier/orders': () => json(tasks([])),
      'PATCH /courier/status': () => json({ status: 'OFF' }),
    });
    start();
    // B31: «Ish / Dam» — sarlavhada, qo'ng'iroqcha oldida.
    const sw = await screen.findByRole('switch', { name: 'Holatim' });
    expect(sw.textContent).toContain('Ish');
    fireEvent.click(sw);
    await waitFor(() => {
      expect(api.calls.some((c) => c.path === '/courier/status')).toBe(true);
    });
    expect(api.calls.find((c) => c.path === '/courier/status')?.body).toEqual({ status: 'OFF' });
  });

  it('Ishdaman: birinchi marta rozilik oynasi → consent: true', async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('COURIER')),
      'GET /courier/orders': () =>
        json(tasks([], { courierStatus: 'OFF', trackingConsent: false })),
      'PATCH /courier/status': () => json({ status: 'FREE' }),
    });
    start('/orders');
    expect(await screen.findByText(/Qabul qilish uchun «Ish» ni yoqing/)).toBeTruthy();
    const sw = await screen.findByRole('switch', { name: 'Holatim' });
    expect(sw.textContent).toContain('Dam');
    fireEvent.click(sw);
    expect(await screen.findByText('Joylashuvni kuzatishga rozilik')).toBeTruthy();
    // Rozilik bermaguncha so'rov ketmaydi.
    expect(api.calls.some((c) => c.path === '/courier/status')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Roziman' }));
    await waitFor(() => {
      expect(api.calls.find((c) => c.path === '/courier/status')?.body).toEqual({
        status: 'FREE',
        consent: true,
      });
    });
  });
});

describe('Kuryer — tafsilot va topshirish', () => {
  it('«Dam» da: buyurtma ko‘rinadi, lekin qabul o‘rniga «Avval Ishdaman ni yoqing»', async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('COURIER')),
      'GET /courier/orders': () => json(tasks([task()], { courierStatus: 'OFF' })),
      [`GET /courier/orders/${ID}`]: () => json(detail()),
      'PATCH /courier/status': () => json({ status: 'FREE' }),
    });
    start(`/task/${ID}`);
    expect(await screen.findByText('Darvoza orqa tomonda')).toBeTruthy();
    expect(
      await screen.findByText('Buyurtmani qabul qilish uchun avval «Ish» ni yoqing'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Surib qabul qiling/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '«Ish» ni yoqish' }));
    await waitFor(() => {
      expect(api.calls.find((c) => c.path === '/courier/status')?.body).toEqual({
        status: 'FREE',
      });
    });
    expect(transitions(api)).toHaveLength(0);
  });

  it('ASSIGNED → surib qabul (If-Match) ; ON_THE_WAY — navigator, topshirish, yetkazilmadi', async () => {
    let current = detail();
    const api = mockApi({
      ...signedInRoutes(fakeUser('COURIER')),
      'GET /courier/orders': () => json(tasks([task()])),
      [`GET /courier/orders/${ID}`]: () => json(current),
      [`POST /orders/${ID}/transition`]: () => {
        current = detail({
          status: 'ON_THE_WAY',
          version: 6,
          allowedTransitions: ['DELIVERED', 'FAILED'],
        });
        return json({});
      },
    });
    start(`/task/${ID}`);
    expect(await screen.findByText('Darvoza orqa tomonda')).toBeTruthy();
    expect(screen.getByText('MOCK Anor')).toBeTruthy();
    const swipe = screen.getByRole('button', { name: /Surib qabul qiling/ });
    fireEvent.keyDown(swipe, { key: 'Enter' });
    await waitFor(() => {
      expect(transitions(api)).toHaveLength(1);
    });
    const call = transitions(api)[0];
    expect(call?.headers.get('if-match')).toBe('4');
    expect((call?.body as { to: string }).to).toBe('ACCEPTED');

    expect(await screen.findByRole('button', { name: "Yo'lni ko'rsatish" })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Topshirish/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Yetkazilmadi' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Magazin yopiq' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yuborish' }));
    await waitFor(() => {
      expect(transitions(api)).toHaveLength(2);
    });
    expect(transitions(api)[1]?.body).toMatchObject({ to: 'FAILED', failReason: 'CLOSED' });
  });

  it('B44/B45: Hujjatlar — nakladnoy va saqlangan chek; xato bo‘lsa qayta urinish', async () => {
    let fail = true;
    mockApi({
      ...signedInRoutes(fakeUser('COURIER')),
      'GET /courier/orders': () => json(tasks([task()])),
      [`GET /courier/orders/${ID}`]: () => json(detail()),
      [`GET /orders/${ID}/receipts`]: () =>
        fail
          ? apiError(500, 'INTERNAL')
          : json([
              {
                id: '01RCP00000000000000000000A',
                kind: 'DELIVERY',
                code: 'ABCDEFGHJK',
                path: '/c/ABCDEFGHJK',
                snapshot: {
                  kind: 'DELIVERY',
                  orderNumber: 'BRF-261214-0001',
                  issuedAt: '2026-12-14T09:30:00.000Z',
                  company: { name: 'BARFF', phone: null },
                  shop: { name: 'MOCK Anor', ownerFullName: 'MOCK Egasi', addressText: 'MOCK' },
                  lines: [],
                  totalPacks: 0,
                  totalPieces: 0,
                  total: 0,
                  paymentMethod: 'CASH',
                  deliveryDate: '2026-12-14',
                  deliverySlot: '09:00-12:00',
                  agentName: null,
                  courierName: null,
                  cashCollected: 0,
                  debtAfter: 0,
                  receivedBy: null,
                  footerText: 'Rahmat!',
                },
                createdAt: '2026-12-14T09:30:00.000Z',
              },
            ]),
    });
    start(`/task/${ID}`);
    expect(await screen.findByRole('heading', { name: 'Hujjatlar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Nakladnoy/ })).toBeTruthy();
    expect(await screen.findByText("Hujjatlarni yuklab bo'lmadi")).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByRole('button', { name: /Yetkazish \(sotuv\) cheki/ })).toBeTruthy();
  });

  it('topshirish: kam miqdor → summa qayta hisoblanadi, farq bo‘lsa izoh', async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('COURIER')),
      'GET /courier/orders': () => json(tasks([task({ status: 'ON_THE_WAY' })])),
      [`GET /courier/orders/${ID}`]: () =>
        json(
          detail({
            status: 'ON_THE_WAY',
            total: 1_250_001,
            cashToCollect: 1_250_001,
            allowedTransitions: ['DELIVERED', 'FAILED'],
          }),
        ),
      [`POST /orders/${ID}/transition`]: () => json({}),
    });
    start(`/task/${ID}/deliver`);
    const cash = await screen.findByLabelText('Olingan naqd');
    expect((cash as HTMLInputElement).value).toBe('1 250 001');
    // P2 dan 1 blok kam: −166 667
    const olmaPacks = screen.getByRole('group', { name: 'MOCK Olma — blok' });
    const minus = within(olmaPacks).getByRole('button', { name: 'Kamaytirish' });
    fireEvent.pointerDown(minus);
    fireEvent.pointerUp(minus);
    await waitFor(() => {
      expect((cash as HTMLInputElement).value).toBe('1 083 334');
    });
    expect(screen.getByText(/Omborga qaytadi: 1 blok/)).toBeTruthy();

    fireEvent.change(cash, { target: { value: '1 000 000' } });
    expect(await screen.findByText(/Farq:/)).toBeTruthy();
    const swipe = screen.getByRole('button', { name: /Surib topshiring/ });
    fireEvent.keyDown(swipe, { key: 'Enter' });
    // izohsiz yuborilmaydi
    await new Promise((r) => setTimeout(r, 50));
    expect(transitions(api)).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Izoh'), { target: { value: 'Mayda yo‘q' } });
    fireEvent.keyDown(screen.getByRole('button', { name: /Surib topshiring/ }), { key: 'Enter' });
    await waitFor(() => {
      expect(transitions(api)).toHaveLength(1);
    });
    expect(transitions(api)[0]?.body).toMatchObject({
      to: 'DELIVERED',
      cashCollected: 1_000_000,
      note: 'Mayda yo‘q',
      delivered: [{ productId: P2, units: 24 }],
    });
    expect(await screen.findByText('Topshirildi!')).toBeTruthy();
  });
});

describe('Kuryer — kassa va tarix', () => {
  it('kassa: jami, qo‘lda, ro‘yxat', async () => {
    const cash: CourierCash = {
      date: '2026-12-09',
      total: 2_000_000,
      onHand: 1_200_000,
      handedOver: false,
      orders: [
        {
          id: ID,
          number: 'B-000101',
          shopName: 'MOCK Baraka market',
          amount: 1_200_000,
          expected: 1_250_000,
          deliveredAt: '2026-12-09T07:30:00.000Z',
          handedOver: false,
        },
      ],
    };
    mockApi({
      ...signedInRoutes(fakeUser('COURIER')),
      'GET /courier/cash': () => json(cash),
    });
    start('/cash');
    expect(await screen.findByText('MOCK Baraka market')).toBeTruthy();
    expect(screen.getByText('Adminga topshirilmagan')).toBeTruthy();
    expect(screen.getByText(/Kutilgan: 1 250 000/)).toBeTruthy();
  });

  it('tarix: sabab bilan', async () => {
    const hist: CourierHistory = {
      items: [
        {
          id: ID,
          number: 'B-000101',
          status: 'FAILED',
          shopName: 'MOCK Baraka market',
          addressText: 'MOCK',
          total: 1_000_000,
          cashCollected: null,
          paymentMethod: 'CASH',
          at: '2026-12-09T07:30:00.000Z',
          failReason: 'NO_ANSWER',
        },
      ],
      page: 1,
      hasMore: false,
    };
    mockApi({
      ...signedInRoutes(fakeUser('COURIER')),
      'GET /courier/history?page=1': () => json(hist),
    });
    start('/history');
    expect(await screen.findByText('Telefon javob bermadi')).toBeTruthy();
  });
});
