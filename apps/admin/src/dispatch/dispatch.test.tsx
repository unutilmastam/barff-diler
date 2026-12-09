// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { apiError, fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type { DispatchBoard, DispatchCourier, DispatchOrder } from '@barff/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from '../definition';
import { tashkentDay } from './api';

const TODAY = tashkentDay(0);
const BOARD = `GET /admin/dispatch?date=${TODAY}`;

function order(n: number, over: Partial<DispatchOrder> = {}): DispatchOrder {
  return {
    id: `01ORD0000000000000000000${String(n).padStart(2, '0')}`,
    number: `B-00010${String(n)}`,
    status: 'READY',
    shopName: `MOCK Do'kon ${String(n)}`,
    addressText: 'MOCK Denov, Amir Temur 11',
    lat: 38.27,
    lng: 67.9,
    deliveryDate: TODAY,
    deliverySlot: '09:00-13:00',
    paymentMethod: 'CASH',
    total: 1_000_000 * n,
    totalPacks: 4 * n,
    late: false,
    courierId: null,
    tripId: null,
    version: n,
    ...over,
  };
}

function courier(n: number, over: Partial<DispatchCourier> = {}): DispatchCourier {
  return {
    id: `01COUR00000000000000000000`.slice(0, 24) + String(n).padStart(2, '0'),
    name: `MOCK Kuryer ${String(n)}`,
    phone: `+99890000000${String(n)}`,
    vehicle: 'MOCK Damas',
    status: 'FREE',
    activeOrders: 0,
    activePacks: 0,
    deliveredToday: 0,
    ...over,
  };
}

function board(over: Partial<DispatchBoard> = {}): DispatchBoard {
  return {
    queue: [order(1, { late: true }), order(2)],
    couriers: [courier(1), courier(2)],
    trips: [],
    serverTime: new Date().toISOString(),
    ...over,
  };
}

function start() {
  window.history.replaceState(null, '', '/dispatch');
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

describe('Admin dispetcher (B13)', () => {
  it('belgilab biriktirish: ikki buyurtma → kuryer tanlash → bitta so‘rov (versiyalar bilan)', async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      [BOARD]: () => json(board()),
      'POST /admin/dispatch/assign': () =>
        json({
          tripId: '01TRIP0000000000000000000A',
          assigned: [order(1).id, order(2).id],
          failed: [],
        }),
    });
    start();
    expect(await screen.findByText('B-000101')).toBeTruthy();
    expect(screen.getByText('1 tasi kechikmoqda')).toBeTruthy();
    expect(document.querySelector('[data-order="B-000101"]')?.hasAttribute('data-late')).toBe(true);

    fireEvent.click(screen.getByRole('checkbox', { name: 'B-000101 — belgilash' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'B-000102 — belgilash' }));
    const bar = screen.getByRole('region', { name: 'Belgilangan buyurtmalar' });
    expect(within(bar).getByText('2 ta belgilandi')).toBeTruthy();
    expect(within(bar).getByText(/12 yashik/)).toBeTruthy();

    fireEvent.click(within(bar).getByRole('button', { name: 'Kuryerga berish' }));
    fireEvent.click(await screen.findByRole('button', { name: /MOCK Kuryer 2/ }));
    await waitFor(() => {
      expect(api.calls.some((c) => c.path === '/admin/dispatch/assign')).toBe(true);
    });
    const post = api.calls.find((c) => c.path === '/admin/dispatch/assign');
    expect(post?.body).toEqual({
      courierId: courier(2).id,
      orders: [
        { id: order(1).id, version: 1 },
        { id: order(2).id, version: 2 },
      ],
    });
    expect(await screen.findByText('2 ta buyurtma MOCK Kuryer 2 ga berildi')).toBeTruthy();
  });

  it('qisman: biri o‘tmasa — ogohlantirish', async () => {
    mockApi({
      ...signedInRoutes(fakeUser('MANAGER')),
      [BOARD]: () => json(board()),
      'POST /admin/dispatch/assign': () =>
        json({
          tripId: '01TRIP0000000000000000000A',
          assigned: [order(1).id],
          failed: [{ id: order(2).id, code: 'VERSION_CONFLICT', message: 'Buyurtma o‘zgargan' }],
        }),
    });
    start();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'B-000101 — belgilash' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'B-000102 — belgilash' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kuryerga berish' }));
    fireEvent.click(await screen.findByRole('button', { name: /MOCK Kuryer 1/ }));
    expect(await screen.findByText("1 tasi berildi, 1 tasi o'tmadi")).toBeTruthy();
  });

  it('kuryer reysi: buyurtmani qaytarib olish (ASSIGNED → READY, If-Match)', async () => {
    const onTrip = order(3, { status: 'ASSIGNED', courierId: courier(1).id, version: 7 });
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      [BOARD]: () =>
        json(
          board({
            queue: [],
            couriers: [courier(1, { status: 'BUSY', activeOrders: 1, activePacks: 12 })],
            trips: [
              {
                id: '01TRIP0000000000000000000A',
                courierId: courier(1).id,
                date: TODAY,
                status: 'PLANNED',
                startedAt: null,
                orders: [onTrip],
                totalPacks: 12,
                cashToCollect: 3_000_000,
              },
            ],
          }),
        ),
      [`POST /orders/${onTrip.id}/transition`]: () => json({}),
    });
    start();
    expect(await screen.findByText("Kuryerga beriladigan buyurtma yo'q")).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Kuryerlar' }));
    const card = await screen.findByRole('region', { name: 'MOCK Kuryer 1' });
    expect(within(card).getByText('1 ta buyurtma, 12 yashik')).toBeTruthy();
    expect(within(card).getByText(/rejada/)).toBeTruthy();
    fireEvent.click(
      within(card).getByRole('button', { name: 'B-000103 — kuryerdan qaytarib olish' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Qaytarib olish' }));
    await waitFor(() => {
      expect(api.calls.some((c) => c.path.endsWith('/transition'))).toBe(true);
    });
    const post = api.calls.find((c) => c.path.endsWith('/transition'));
    expect(post?.body).toEqual({ to: 'READY' });
    expect(post?.headers.get('If-Match')).toBe('7');
  });

  it('direktor: faqat ko‘rish — belgilash yo‘q', async () => {
    mockApi({
      ...signedInRoutes(fakeUser('OWNER')),
      [BOARD]: () => json(board()),
    });
    start();
    expect(await screen.findByText('B-000101')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('xato holati — qayta urinish', async () => {
    let n = 0;
    mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      [BOARD]: () => {
        n += 1;
        // retry: 1 — ikki urinish ham xato bo'lsa xato holati ko'rinadi.
        return n <= 2 ? apiError(500, 'INTERNAL') : json(board());
      },
    });
    start();
    expect(await screen.findByText("Dispetcher ma'lumotini yuklab bo'lmadi")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByText('B-000101')).toBeTruthy();
  });
});
