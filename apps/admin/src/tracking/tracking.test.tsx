// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { apiError, fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type { LiveCourier, TrackingLive } from '@barff/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from '../definition';
import { tashkentDay } from '../dispatch/api';
import { positionAt } from './format';

const NOW = '2026-12-09T07:00:00.000Z';
const C1 = '01COUR000000000000000000A1';

function courier(over: Partial<LiveCourier> = {}): LiveCourier {
  return {
    id: C1,
    name: 'MOCK Kuryer 1',
    phone: '+998900000004',
    vehicle: 'MOCK Damas',
    status: 'BUSY',
    position: {
      lat: 41.3,
      lng: 69.25,
      speedKmh: 42,
      course: 90,
      accuracyM: 8,
      source: 'PHONE',
      recordedAt: '2026-12-09T06:59:30.000Z',
      stale: false,
      stoppedSince: null,
    },
    tone: 'delivering',
    orders: [
      {
        id: '01ORD00000000000000000000A',
        number: 'B-000101',
        status: 'ON_THE_WAY',
        shopName: 'MOCK Baraka',
        lat: 41.31,
        lng: 69.26,
        distanceM: 1400,
      },
    ],
    cashToCollect: 1_250_000,
    deliveredToday: 3,
    ...over,
  };
}

function live(over: Partial<TrackingLive> = {}): TrackingLive {
  return {
    items: [
      courier(),
      courier({
        id: `${C1.slice(0, -1)}2`,
        name: 'MOCK Kuryer 2',
        status: 'OFF',
        position: null,
        tone: null,
        orders: [],
      }),
    ],
    alerts: [
      {
        id: 1,
        courierId: C1,
        courierName: 'MOCK Kuryer 1',
        type: 'OVERSPEED',
        orderNumber: null,
        createdAt: '2026-12-09T06:50:00.000Z',
      },
    ],
    overspeedKmh: 90,
    serverTime: NOW,
    ...over,
  };
}

function start() {
  window.history.replaceState(null, '', '/tracking');
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

describe('Admin jonli kuzatuv (B15)', () => {
  it('kuryerlar ro‘yxati, holat, ogohlantirish; tanlash → tafsilot va bugungi iz', async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /admin/tracking/live': () => json(live()),
      [`GET /admin/tracking/${C1}/trail?date=${tashkentDay()}`]: () =>
        json({
          courierId: C1,
          date: tashkentDay(),
          points: [],
          stops: [],
          deliveries: [],
          distanceKm: 12.4,
          movingSec: 3600,
          stoppedSec: 600,
        }),
    });
    start();
    expect(await screen.findByText('MOCK Kuryer 2')).toBeTruthy();
    expect(screen.getByText(/Tezlik chegarasidan oshdi/)).toBeTruthy();
    expect(screen.getByText(/42 km\/soat/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /MOCK Kuryer 1/ }));
    expect(await screen.findByText(/Bugun yetkazdi: 3/)).toBeTruthy();
    expect(screen.getByText('B-000101')).toBeTruthy();
    await waitFor(() => {
      expect(api.calls.some((c) => c.path.includes('/trail'))).toBe(true);
    });
    expect(await screen.findByText('12,4 km')).toBeTruthy();
  });

  it('xato — qayta urinish; bo‘sh — empty state', async () => {
    let fail = true;
    mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /admin/tracking/live': () =>
        fail ? apiError(500, 'INTERNAL', 'x') : json(live({ items: [] })),
    });
    start();
    expect(await screen.findByText("Kuzatuv ma'lumotini yuklab bo'lmadi")).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: /Qayta/ }));
    expect(await screen.findByText("Kuryer yo'q")).toBeTruthy();
  });
});

describe('tarix pleyeri: positionAt', () => {
  const pts = [
    [41.3, 69.2, 0, 0],
    [41.31, 69.2, 10_000, 40],
  ] as const;
  it('oraliqda chiziqli, yo‘nalish shimolga', () => {
    const p = positionAt(pts, 5_000);
    expect(p?.lat).toBeCloseTo(41.305, 5);
    expect(p?.course).toBe(0);
    expect(p?.kmh).toBe(40);
  });
  it('chegaradan tashqari — birinchi/oxirgi nuqta', () => {
    expect(positionAt(pts, -1)?.lat).toBe(41.3);
    expect(positionAt(pts, 99_999)?.lat).toBe(41.31);
    expect(positionAt([], 0)).toBeNull();
  });
});
