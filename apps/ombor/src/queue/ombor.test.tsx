// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { apiError, fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type {
  StockRow,
  WarehouseCourier,
  WarehouseOrderCard,
  WarehouseOrderDetail,
  WarehouseQueue,
} from '@barff/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { definition } from '../definition';

const ID = '01ORD00000000000000000000A';
const P1 = '01PROD0000000000000000000A';
const P2 = '01PROD0000000000000000000B';
const COURIER = '01COUR0000000000000000000A';

function card(over: Partial<WarehouseOrderCard> = {}): WarehouseOrderCard {
  return {
    id: ID,
    thumbs: [],
    number: 'B-000101',
    status: 'NEW',
    shopName: 'MOCK Baraka market',
    addressText: 'MOCK Chilonzor 1',
    deliveryDate: '2026-12-10',
    deliverySlot: '09:00-13:00',
    paymentMethod: 'CASH',
    totalPacks: 8,
    lines: 2,
    pickedLines: 0,
    comment: 'Darvoza orqa tomonda',
    courier: null,
    late: false,
    lastEvent: null,
    version: 3,
    allowedTransitions: ['PICKING'],
    ...over,
  };
}

function queue(items: WarehouseOrderCard[]): WarehouseQueue {
  return { items, requireAdminConfirmation: false, serverTime: '2026-12-09T05:00:00.000Z' };
}

function detail(over: Partial<WarehouseOrderDetail> = {}): WarehouseOrderDetail {
  return {
    ...card({ status: 'PICKING', allowedTransitions: ['READY', 'PICK_ISSUE'] }),
    shopPhone: '+998901234567',
    landmark: null,
    agentName: 'MOCK Bobur',
    packedPhotoUrl: null,
    events: [],
    items: [
      {
        productId: P1,
        name: { uz: 'MOCK Anor', ru: 'MOCK Гранат' },
        imageUrl: '/a.webp',
        flavor: 'granat',
        volumeMl: 1000,
        measureUnit: 'ml',
        packSize: 12,
        qtyPacks: 5,
        qtyLoose: 0,
        pickedQty: null,
        pickedLoose: null,
        pickNote: null,
        location: 'A-03',
        onHand: 480,
      },
      {
        productId: P2,
        name: { uz: 'MOCK Olma', ru: 'MOCK Яблоко' },
        imageUrl: '/b.webp',
        flavor: 'olma',
        volumeMl: 1000,
        measureUnit: 'ml',
        packSize: 12,
        qtyPacks: 3,
        qtyLoose: 0,
        pickedQty: null,
        pickedLoose: null,
        pickNote: null,
        location: 'B-01',
        onHand: 24,
      },
    ],
    ...over,
  };
}

const courier: WarehouseCourier = {
  id: COURIER,
  name: 'MOCK Sardor',
  phone: '+998901112233',
  vehicle: 'Damas 01A123BC',
  avatarUrl: null,
  status: 'FREE',
  activeOrders: 1,
  activePacks: 6,
  deliveredToday: 4,
};

function start(path = '/') {
  window.history.replaceState(null, '', path);
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

const transitions = (api: ReturnType<typeof mockApi>) =>
  api.calls.filter((c) => c.path === `/orders/${ID}/transition`);

afterEach(() => {
  localStorage.clear();
});

describe('Ombor — navbat', () => {
  it('NEW → "Qabul qilib yig\'ish" (If-Match) → yig\'ish sahifasi', async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('WAREHOUSE')),
      'GET /warehouse/queue': () => json(queue([card()])),
      [`POST /orders/${ID}/transition`]: () => json({}),
      [`GET /warehouse/orders/${ID}`]: () => json(detail()),
    });
    start();
    expect(await screen.findByText('MOCK Baraka market')).toBeTruthy();
    expect(screen.getByText('Darvoza orqa tomonda')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: "Qabul qilib yig'ish" }));
    expect(await screen.findByRole('heading', { name: "Yig'ish · B-000101" })).toBeTruthy();
    const [post] = transitions(api);
    expect(post?.body).toEqual({ to: 'PICKING' });
    expect(post?.headers.get('If-Match')).toBe('3');
  });

  it('B101: yetkazilmagan — qayta yuborilmaguncha "Tayyor" yo\'q; yuborilgach bor', async () => {
    const failed = card({
      status: 'FAILED',
      allowedTransitions: [],
      lastEvent: { to: 'FAILED', actorName: 'MOCK Kuryer', actorRole: 'COURIER', at: '' },
    });
    const ID2 = '01ORD00000000000000000000B';
    const resent = card({
      id: ID2,
      number: 'B-000102',
      shopName: 'MOCK Husin market',
      status: 'FAILED',
      allowedTransitions: ['READY'],
      lastEvent: {
        to: 'FAILED',
        actorName: 'MOCK Bobur',
        actorRole: 'AGENT',
        at: '',
        rescheduledTo: '2026-12-23',
      },
    });
    const api = mockApi({
      ...signedInRoutes(fakeUser('WAREHOUSE')),
      'GET /warehouse/queue': () => json(queue([failed, resent])),
      [`POST /orders/${ID2}/transition`]: () => json({}),
    });
    start();
    fireEvent.mouseDown(await screen.findByRole('tab', { name: /Tayyor/ }), { button: 0 });
    expect(await screen.findByText('Admin yoki agent qayta yuborishini kuting')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tayyor (23.12 ga)' }));
    await waitFor(() => {
      expect(api.calls.some((c) => c.path === `/orders/${ID2}/transition`)).toBe(true);
    });
    expect(api.calls.find((c) => c.path === `/orders/${ID2}/transition`)?.body).toEqual({
      to: 'READY',
    });
    expect(screen.getAllByRole('button', { name: /^Tayyor \(/ })).toHaveLength(1);
  });

  it('qoldiq yetmasa — ro\'yxat va "Baribir boshlash" (allowShortage)', async () => {
    let n = 0;
    const api = mockApi({
      ...signedInRoutes(fakeUser('WAREHOUSE')),
      'GET /warehouse/queue': () => json(queue([card()])),
      [`POST /orders/${ID}/transition`]: () => {
        n += 1;
        return n === 1
          ? apiError(409, 'STOCK_NOT_ENOUGH', 'stock', {
              lines: [{ productId: P2, name: 'MOCK Olma', need: 36, available: 24, packSize: 12 }],
            })
          : json({});
      },
      [`GET /warehouse/orders/${ID}`]: () => json(detail()),
    });
    start();
    fireEvent.click(await screen.findByRole('button', { name: "Qabul qilib yig'ish" }));
    expect(await screen.findByText("Omborda yetarli qoldiq yo'q")).toBeTruthy();
    expect(screen.getByText('kerak 3 blok, bor 2 blok')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Baribir boshlash' }));
    await waitFor(() => {
      expect(n).toBe(2);
    });
    expect(transitions(api)[1]?.body).toEqual({ to: 'PICKING', allowShortage: true });
  });

  it("kechikkan buyurtma belgilanadi; bo'limlar soni", async () => {
    mockApi({
      ...signedInRoutes(fakeUser('WAREHOUSE')),
      'GET /warehouse/queue': () =>
        json(
          queue([
            card({ late: true }),
            card({ id: '01ORD00000000000000000000B', number: 'B-000102', status: 'READY' }),
          ]),
        ),
    });
    start();
    expect(await screen.findByText(/Kechikmoqda/)).toBeTruthy();
    expect(document.querySelector('[data-late]')).toBeTruthy();
    const tabs = screen.getByRole('tablist', { name: "Navbat bo'limlari" });
    expect(within(tabs).getByRole('tab', { name: /Tayyor/ }).textContent).toContain('1');
  });

  it('READY → "Kuryerga berish": bo\'sh kuryer, yuklamasi bilan → ASSIGNED', async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('WAREHOUSE')),
      'GET /warehouse/queue': () =>
        json(queue([card({ status: 'READY', allowedTransitions: ['ASSIGNED'] })])),
      'GET /warehouse/couriers': () => json({ items: [courier] }),
      [`POST /orders/${ID}/transition`]: () => json({}),
    });
    start();
    // Radix Tabs mouseDown bilan almashadi.
    fireEvent.mouseDown(await screen.findByRole('tab', { name: /Tayyor/ }), { button: 0 });
    fireEvent.click(await screen.findByRole('button', { name: 'Kuryerga berish' }));
    const option = await screen.findByRole('button', { name: /MOCK Sardor/ });
    expect(option.textContent).toContain("Bo'sh");
    expect(option.textContent).toContain('1 ta buyurtma, 6 blok');
    fireEvent.click(option);
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kuryerga berish' }));
    await waitFor(() => {
      expect(transitions(api)).toHaveLength(1);
    });
    expect(transitions(api)[0]?.body).toEqual({ to: 'ASSIGNED', courierId: COURIER });
  });
});

describe("Ombor — yig'ish", () => {
  it('"Tayyor" faqat hamma qator belgilanganda; belgilar saqlanadi', async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('WAREHOUSE')),
      [`GET /warehouse/orders/${ID}`]: () => json(detail()),
      [`POST /orders/${ID}/transition`]: () => json({}),
      'GET /warehouse/queue': () => json(queue([])),
    });
    start(`/pick/${ID}`);
    const ready = await screen.findByRole('button', { name: 'Tayyor' });
    expect(ready).toHaveProperty('disabled', true);
    expect(screen.getByText('0 / 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'MOCK Anor — olindi' }));
    expect(screen.getByText('1 / 2')).toBeTruthy();
    expect(localStorage.getItem(`ombor:pick2:${ID}`)).toContain(P1);
    expect(ready).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'MOCK Olma — olindi' }));
    expect(ready).toHaveProperty('disabled', false);
    fireEvent.click(ready);
    await waitFor(() => {
      expect(transitions(api)).toHaveLength(1);
    });
    expect(transitions(api)[0]?.body).toEqual({
      to: 'READY',
      items: [
        { productId: P1, pickedUnits: 60 },
        { productId: P2, pickedUnits: 36 },
      ],
    });
    // Belgilar tozalanadi.
    expect(localStorage.getItem(`ombor:pick2:${ID}`)).toBeNull();
  });

  it('B38: "Tayyor" → kuryer tanlash o\'zi ochiladi → ASSIGNED → navbat', async () => {
    let ready = false;
    const api = mockApi({
      ...signedInRoutes(fakeUser('WAREHOUSE')),
      [`GET /warehouse/orders/${ID}`]: () =>
        json(
          ready
            ? detail({ status: 'READY', version: 4, allowedTransitions: ['ASSIGNED'] })
            : detail(),
        ),
      [`POST /orders/${ID}/transition`]: () => {
        ready = true;
        return json({});
      },
      'GET /warehouse/couriers': () => json({ items: [courier] }),
      'GET /warehouse/queue': () => json(queue([])),
    });
    start(`/pick/${ID}`);
    fireEvent.click(await screen.findByRole('button', { name: 'MOCK Anor — olindi' }));
    fireEvent.click(screen.getByRole('button', { name: 'MOCK Olma — olindi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tayyor' }));
    const option = await screen.findByRole('button', { name: /MOCK Sardor/ });
    fireEvent.click(option);
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kuryerga berish' }));
    await waitFor(() => {
      expect(transitions(api)).toHaveLength(2);
    });
    expect(transitions(api)[1]?.body).toEqual({ to: 'ASSIGNED', courierId: COURIER });
    expect(transitions(api)[1]?.headers.get('if-match')).toContain('4');
    expect(await screen.findByRole('heading', { name: 'Navbat' })).toBeTruthy();
  });

  it('kamomad: haqiqiy miqdor + izoh → "Kamomadni yuborish" (PICK_ISSUE)', async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('WAREHOUSE')),
      [`GET /warehouse/orders/${ID}`]: () => json(detail()),
      [`POST /orders/${ID}/transition`]: () => json({}),
    });
    start(`/pick/${ID}`);
    fireEvent.click(await screen.findByRole('button', { name: 'MOCK Olma: kamomadni belgilash' }));
    const dialog = await screen.findByRole('dialog');
    // Boshlang'ich qiymat — ombordagi qoldiq (2).
    expect(within(dialog).getByText('2')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Izoh (ixtiyoriy)'), {
      target: { value: 'Ikkitasi singan' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Belgilash' }));
    expect(await screen.findByText(/3 blok o‘rniga 2 blok/, { selector: 'span' })).toBeTruthy();
    const send = screen.getByRole('button', { name: 'Kamomadni yuborish' });
    expect(send).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'MOCK Anor — olindi' }));
    expect(send).toHaveProperty('disabled', false);
    fireEvent.click(send);
    await waitFor(() => {
      expect(transitions(api)).toHaveLength(1);
    });
    expect(transitions(api)[0]?.body).toEqual({
      to: 'PICK_ISSUE',
      items: [
        { productId: P1, pickedUnits: 60 },
        { productId: P2, pickedUnits: 24, note: 'Ikkitasi singan' },
      ],
    });
  });
});

describe('Ombor — qoldiq', () => {
  const row: StockRow = {
    productId: P2,
    name: { uz: 'MOCK Olma', ru: 'MOCK Яблоко' },
    imageUrl: '/b.webp',
    flavor: 'olma',
    volumeMl: 1000,
    measureUnit: 'ml',
    packSize: 12,
    isActive: true,
    onHand: 24,
    reserved: 36,
    available: -12,
    minLevel: 120,
    location: 'B-01',
    low: true,
  };

  it("kam qolganlar qizil; kirim qo'shish", async () => {
    const api = mockApi({
      ...signedInRoutes(fakeUser('WAREHOUSE')),
      'GET /stock': () => json({ items: [row] }),
      'GET /stock?low=true': () => json({ items: [row] }),
      'POST /stock/movements': () => json({ ...row, onHand: 312, available: 276, low: false }, 201),
    });
    start('/stock');
    expect(await screen.findByText('MOCK Olma')).toBeTruthy();
    expect(document.querySelector('[data-low]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Faqat kamlar' }));
    await waitFor(() => {
      expect(api.calls.some((c) => c.path === '/stock?low=true')).toBe(true);
    });
    fireEvent.click(screen.getByRole('button', { name: 'MOCK Olma: kirim yoki tuzatish' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Kelgan miqdor'), { target: { value: '24' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => {
      expect(api.calls.some((c) => c.method === 'POST' && c.path === '/stock/movements')).toBe(
        true,
      );
    });
    const post = api.calls.find((c) => c.method === 'POST' && c.path === '/stock/movements');
    // 24 blok × 12 = 288 dona (qoldiq DONADA).
    expect(post?.body).toEqual({ productId: P2, type: 'IN', qty: 288 });
  });
});
