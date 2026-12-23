// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import {
  anonymousRoutes,
  apiError,
  fakeUser,
  json,
  mockApi,
  signedInRoutes,
} from '@barff/core/test';
import type { CatalogProduct, Category } from '@barff/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useCartStore } from './cart/store';
import { definition } from './definition';

const AGENT = fakeUser('AGENT');

function product(
  over: Partial<CatalogProduct> & Pick<CatalogProduct, 'id' | 'flavor'>,
): CatalogProduct {
  return {
    slug: over.flavor,
    category: 'klassik',
    name: { uz: `${over.flavor} sharbati`, uzCyrl: over.flavor, ru: over.flavor },
    volumeMl: 350,
    measureUnit: 'ml',
    packSize: 12,
    packWeightG: null,
    shelfLifeDays: null,
    imageUrl: `/api/v1/files/products/mock-${over.flavor}.webp`,
    barcode: null,
    packPrice: 120_000,
    availability: 'IN_STOCK',
    isMock: true,
    ...over,
  };
}

const PRODUCTS: CatalogProduct[] = [
  product({ id: '01AAAAAAAAAAAAAAAAAAAAAAAA', flavor: 'olma' }),
  product({ id: '01BBBBBBBBBBBBBBBBBBBBBBBB', flavor: 'olcha', packPrice: 150_000 }),
  product({ id: '01CCCCCCCCCCCCCCCCCCCCCCCC', flavor: 'granat', availability: 'OUT' }),
];
const CATEGORIES: Category[] = [
  { slug: 'klassik', name: { uz: 'Klassik', ru: 'Классик' }, sort: 1, icon: null },
];

function catalogRoutes(items: CatalogProduct[] = PRODUCTS) {
  return {
    ...signedInRoutes(AGENT),
    'GET /products': () => json({ items, total: items.length, page: 1, minOrderAmount: 500_000 }),
    'GET /categories': () => json(CATEGORIES),
  };
}

function start(path = '/') {
  window.history.replaceState(null, '', path);
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

describe('BARFF Agent', () => {
  beforeEach(() => {
    useCartStore.setState({
      ownerId: null,
      lines: {},
      legacyPacks: {},
      shopId: null,
      unit: 'PACK',
    });
    sessionStorage.clear();
  });

  it('kirmagan — login sahifasi ilova nomi bilan', async () => {
    mockApi(anonymousRoutes());
    start();
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeTruthy();
    expect(screen.getAllByText('BARFF Agent').length).toBeGreaterThan(0);
  });

  it('AGENT — menyu (pastki panel, docs/13 §1)', async () => {
    mockApi(signedInRoutes(AGENT));
    start();
    const nav = await screen.findByRole('navigation', { name: 'Asosiy menyu' });
    const labels = within(nav)
      .getAllByRole('link')
      .map((el) => el.textContent)
      .concat(
        within(nav)
          .queryAllByRole('button')
          .map((el) => el.textContent),
      );
    // B41 (namuna 06): o'rtada "+ Yangi buyurtma"; B42: Statistika → Mahsulotlar.
    expect(labels).toEqual([
      'Bosh sahifa',
      'Mahsulotlar',
      'Yangi buyurtma',
      'Mijozlar',
      'Sozlamalar',
    ]);
  });

  it('B102: bosh sahifa — «Naqd» kartasi; bosilsa davr tanlanadi (1 hafta) va eslab qolinadi', async () => {
    localStorage.removeItem('barff-cash-period');
    const day = { orders: 1, amount: 500_000, newShops: 0, delivered: 1 };
    const api = mockApi({
      ...signedInRoutes(AGENT),
      'GET /agent/home': () =>
        json({
          today: day,
          yesterday: day,
          active: [],
          activeCount: 0,
          nearby: [],
          week: [],
          days: [],
        }),
      'GET /agent/cash?period=day': () =>
        json({ period: 'day', cash: 4_920_000, transfer: 687_000, count: 7 }),
      'GET /agent/cash?period=week': () =>
        json({ period: 'week', cash: 12_400_000, transfer: 687_000, count: 19 }),
      'GET /agent/cash?period=yesterday': () =>
        json({ period: 'yesterday', cash: 3_100_000, transfer: 0, count: 4 }),
      'GET /agent/cash?period=date&date=2026-12-20': () =>
        json({ period: 'date', date: '2026-12-20', cash: 2_500_000, transfer: 0, count: 3 }),
      'GET /debts?filter=all': () => json({ items: [], totalDebt: 0, overdueDebt: 0, count: 0 }),
      'GET /orders/failed': () => json({ items: [] }),
    });
    start('/');
    const tile = await screen.findByTestId('cash-tile');
    await waitFor(() => {
      expect(tile.textContent).toContain('4.9M');
    });
    expect(tile.textContent).toContain('Bugun');
    fireEvent.click(tile);
    fireEvent.click(await screen.findByRole('button', { name: '1 hafta' }));
    await waitFor(() => {
      expect(screen.getByTestId('cash-tile').textContent).toContain('12.4M');
    });
    expect(screen.getByTestId('cash-tile').textContent).toContain('1 hafta');
    expect(api.calls.some((c) => c.path === '/agent/cash?period=week')).toBe(true);
    expect(localStorage.getItem('barff-cash-period')).toBe('week');
    // B107: "Kecha" va istalgan sana.
    fireEvent.click(screen.getByTestId('cash-tile'));
    fireEvent.click(await screen.findByRole('button', { name: 'Kecha' }));
    await waitFor(() => {
      expect(screen.getByTestId('cash-tile').textContent).toContain('3.1M');
    });
    fireEvent.click(screen.getByTestId('cash-tile'));
    fireEvent.change(await screen.findByLabelText('Yoki sanani tanlang'), {
      target: { value: '2026-12-20' },
    });
    await waitFor(() => {
      expect(screen.getByTestId('cash-tile').textContent).toContain('2.5M');
    });
    expect(screen.getByTestId('cash-tile').textContent).toContain('20.12.2026');
  });

  it('B42/B80: Sozlamalar → Analitika', async () => {
    mockApi(signedInRoutes(AGENT));
    start('/settings');
    const row = await screen.findByRole('button', { name: /Analitika/ });
    fireEvent.click(row);
    await waitFor(() => {
      expect(window.location.pathname).toBe('/stats');
    });
  });

  it('VENDOR (SMY) — diler ilovasiga kira olmaydi', async () => {
    mockApi(signedInRoutes(fakeUser('VENDOR')));
    start();
    // B60: alohida "boshqa ilova" oynasi yo'q — kirish oynasi.
    await waitFor(() => {
      expect(window.location.pathname).toBe('/login');
    });
    expect(screen.queryByText(/Bu ilova/)).toBeNull();
  });

  it('boshqa rol (COURIER) — kirish oynasi (B60)', async () => {
    mockApi(signedInRoutes(fakeUser('COURIER')));
    start();
    // B60: alohida "boshqa ilova" oynasi yo'q — kirish oynasi.
    await waitFor(() => {
      expect(window.location.pathname).toBe('/login');
    });
    expect(screen.queryByText(/Bu ilova/)).toBeNull();
  });

  it('katalog: kartalar, qidiruv, bo‘sh holat va filtrni tozalash', async () => {
    mockApi(catalogRoutes());
    start('/catalog');
    expect(await screen.findByText('olma sharbati')).toBeTruthy();
    expect(screen.getByText('olcha sharbati')).toBeTruthy();
    const search = screen.getByRole('searchbox', { name: 'Mahsulot qidirish' });
    fireEvent.change(search, { target: { value: 'olch' } });
    expect(await screen.findByText('1 ta mahsulot')).toBeTruthy();
    expect(screen.queryByText('olma sharbati')).toBeNull();
    fireEvent.change(search, { target: { value: 'yo‘q-narsa' } });
    expect(await screen.findByText('Hech narsa topilmadi')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Filtrni tozalash' }));
    expect(await screen.findByText('olma sharbati')).toBeTruthy();
  });

  it('katalog: savatga qo‘shish → stepper va savat paneli; tugagan — o‘chirilgan', async () => {
    mockApi(catalogRoutes());
    start('/catalog');
    fireEvent.click(
      await screen.findByRole('button', { name: "olcha sharbati — savatga qo'shish" }),
    );
    expect(screen.getByRole('group', { name: 'olcha sharbati, blok soni' })).toBeTruthy();
    const cartLink = await screen.findByRole('link', {
      name: /Savatga o'tish: 1 blok · jami 12 dona/,
    });
    expect(cartLink.textContent).toContain('150 000');
    expect(useCartStore.getState().lines).toEqual({ '01BBBBBBBBBBBBBBBBBBBBBBBB': 12 });
    const out = screen.getByRole('button', { name: "granat sharbati — savatga qo'shish" });
    expect((out as HTMLButtonElement).disabled).toBe(true);
  });

  it('katalog: DONA rejimi — dona narxi va dona bo‘yicha qo‘shish', async () => {
    mockApi(catalogRoutes());
    start('/catalog');
    const toggle = await screen.findByRole('radiogroup', { name: /Hisob birligi/ });
    fireEvent.click(within(toggle).getByRole('radio', { name: 'DONA' }));
    expect(useCartStore.getState().unit).toBe('PIECE');
    expect(within(toggle).getByRole('radio', { name: 'DONA' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: "olma sharbati — savatga qo'shish" }));
    expect(screen.getByRole('group', { name: 'olma sharbati, dona soni' })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('button', { name: "Ko'paytirish" }), { key: 'Enter' });
    expect(useCartStore.getState().lines).toEqual({ '01AAAAAAAAAAAAAAAAAAAAAAAA': 2 });
    // Dona narxi: 120 000 / 12 = 10 000 → 2 dona = 20 000.
    const cartLink = await screen.findByRole('link', { name: /Savatga o'tish: 2 dona/ });
    expect(cartLink.textContent).toContain('20 000');
    // BLOK ga qaytsa — karta "+" tugmasi, savatdagi aniq miqdor ko'rinadi.
    fireEvent.click(within(toggle).getByRole('radio', { name: 'BLOK' }));
    expect(await screen.findByText('Savatda: 2 dona')).toBeTruthy();
  });

  it('katalog: bo‘sh holat', async () => {
    mockApi(catalogRoutes([]));
    start('/catalog');
    expect(await screen.findByText("Katalog hozircha bo'sh")).toBeTruthy();
  });

  it('katalog: xato — qayta urinish', async () => {
    let fail = true;
    mockApi({
      ...catalogRoutes(),
      'GET /products': () =>
        fail ? apiError(500, 'INTERNAL') : json({ items: PRODUCTS, total: 3, page: 1 }),
    });
    start('/catalog');
    const retry = await screen.findByRole('button', { name: /Qayta urinish/ }, { timeout: 4000 });
    fail = false;
    fireEvent.click(retry);
    expect(await screen.findByText('olma sharbati')).toBeTruthy();
  });

  it('mahsulot sahifasi: miqdor va savatga qo‘shish', async () => {
    mockApi(catalogRoutes());
    start('/product/01AAAAAAAAAAAAAAAAAAAAAAAA');
    expect(await screen.findByRole('heading', { level: 2, name: 'olma sharbati' })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('button', { name: "Ko'paytirish" }), { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: "Savatga qo'shish" }));
    expect(useCartStore.getState().lines).toEqual({ '01AAAAAAAAAAAAAAAAAAAAAAAA': 24 });
    expect(await screen.findByText('Savatda: 2 blok')).toBeTruthy();
  });

  it('mahsulot sahifasi: topilmadi', async () => {
    mockApi(catalogRoutes());
    start('/product/01ZZZZZZZZZZZZZZZZZZZZZZZZ');
    expect(await screen.findByText('Mahsulot topilmadi')).toBeTruthy();
  });

  it('katalog: raqamni bosish — klaviatura; 20 tugmasi bir bosishda', async () => {
    mockApi(catalogRoutes());
    start('/catalog');
    fireEvent.click(
      await screen.findByRole('button', { name: "olma sharbati — savatga qo'shish" }),
    );
    fireEvent.click(screen.getByRole('button', { name: /Miqdorni kiritish: 1/ }));
    const pad = await screen.findByRole('dialog', { name: /olma sharbati — blok soni/ });
    fireEvent.click(within(pad).getByRole('button', { name: '20' }));
    expect(useCartStore.getState().lines).toEqual({ '01AAAAAAAAAAAAAAAAAAAAAAAA': 240 });

    fireEvent.click(screen.getByRole('button', { name: /Miqdorni kiritish: 20/ }));
    const pad2 = await screen.findByRole('dialog', { name: /blok soni/ });
    fireEvent.click(within(pad2).getByRole('button', { name: '3' }));
    fireEvent.click(within(pad2).getByRole('button', { name: '5' }));
    expect(within(pad2).getByText('35')).toBeTruthy();
    fireEvent.click(within(pad2).getByRole('button', { name: 'Tayyor' }));
    expect(useCartStore.getState().lines).toEqual({ '01AAAAAAAAAAAAAAAAAAAAAAAA': 420 });
  });

  it('katalog: kartani bosish — mahsulot Sheet’i, savatga qo‘shilgach yopiladi', async () => {
    mockApi(catalogRoutes());
    start('/catalog');
    fireEvent.click(await screen.findByRole('link', { name: /olcha sharbati/ }));
    const sheet = await screen.findByRole('dialog', { name: 'olcha sharbati' });
    expect(window.location.pathname).toBe('/catalog');
    fireEvent.click(within(sheet).getByRole('button', { name: "Savatga qo'shish" }));
    expect(useCartStore.getState().lines).toEqual({ '01BBBBBBBBBBBBBBBBBBBBBBBB': 12 });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'olcha sharbati' })).toBeNull();
    });
  });

  it('savat: qatorlar, minimal summa, o‘chirish → Qaytarish (Undo)', async () => {
    useCartStore.setState({
      ownerId: AGENT.id,
      lines: { '01AAAAAAAAAAAAAAAAAAAAAAAA': 12, '01BBBBBBBBBBBBBBBBBBBBBBBB': 12 },
      shopId: null,
    });
    mockApi(catalogRoutes());
    start('/cart');
    expect(await screen.findByText(/Yana 230 000/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rasmiylashtirish' })).toHaveProperty(
      'disabled',
      true,
    );
    fireEvent.click(screen.getByRole('button', { name: "olma sharbati — savatdan o'chirish" }));
    expect(useCartStore.getState().lines).toEqual({ '01BBBBBBBBBBBBBBBBBBBBBBBB': 12 });
    fireEvent.click(await screen.findByRole('button', { name: 'Qaytarish' }));
    expect(useCartStore.getState().lines).toEqual({
      '01AAAAAAAAAAAAAAAAAAAAAAAA': 12,
      '01BBBBBBBBBBBBBBBBBBBBBBBB': 12,
    });
  });

  it('savat: bo‘sh holat — katalogga havola', async () => {
    mockApi(catalogRoutes());
    start('/cart');
    expect(await screen.findByText("Savat bo'sh")).toBeTruthy();
    expect(screen.getByRole('link', { name: "Katalogga o'tish" }).getAttribute('href')).toBe(
      '/catalog',
    );
  });

  it('katalog: 60 mahsulot — virtualizatsiya (hammasi birdan chizilmaydi)', async () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      product({
        id: `01${String(i).padStart(2, '0')}AAAAAAAAAAAAAAAAAAAAAA`.slice(0, 26),
        flavor: 'olma',
        name: { uz: `Mahsulot ${String(i)}`, uzCyrl: 'x', ru: 'x' },
      }),
    );
    mockApi(catalogRoutes(many));
    start('/catalog');
    // jsdom qator balandligini o'lchamaydi (0 px) — faqat "hammasi birdan emas" tekshiriladi.
    expect((await screen.findAllByText(/^Mahsulot \d+$/)).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('article').length).toBeLessThan(60);
  });

  it('magazin tanlangan — /products?shopId= so‘raladi', async () => {
    useCartStore.setState({ ownerId: AGENT.id, lines: {}, shopId: '01SHOP0000000000000000000A' });
    const { calls } = mockApi({
      ...catalogRoutes(),
      'GET /products?shopId=01SHOP0000000000000000000A': () =>
        json({ items: PRODUCTS, total: 3, page: 1, minOrderAmount: null }),
    });
    start('/catalog');
    expect(await screen.findByText('olma sharbati')).toBeTruthy();
    await waitFor(() => {
      expect(calls.some((c) => c.path === '/products?shopId=01SHOP0000000000000000000A')).toBe(
        true,
      );
    });
  });

  it('B100: yetkazilmagan — sabab, ro‘yxat, agent sana tanlab qayta yuboradi, holat FAILED qoladi (bekor qila olmaydi)', async () => {
    const ID = '01ORD00000000000000000000F';
    const failure = {
      reason: 'CLOSED' as const,
      note: null,
      courierName: 'MOCK Kuryer',
      at: '2026-12-22T12:05:00.000Z',
      rescheduledTo: null,
      rescheduledBy: null,
      canReschedule: true,
    };
    const order = {
      id: ID,
      number: 'BRF-261220-0004',
      invoiceNo: 4,
      status: 'FAILED',
      shopId: '01SHOP0000000000000000000A',
      shopName: 'MOCK Husin market',
      total: 108_000,
      totalPacks: 2,
      paymentMethod: 'CREDIT',
      deliveryDate: '2026-12-21',
      deliverySlot: '09:00-12:00',
      createdAt: '2026-12-20T14:36:00.000Z',
      updatedAt: '2026-12-22T12:05:00.000Z',
      clientId: null,
      thumbs: [],
      shop: {
        id: '01SHOP0000000000000000000A',
        name: 'MOCK Husin market',
        ownerFullName: 'MOCK Husin',
        ownerPhone: '+998901234567',
        addressText: 'MOCK Sariosiyo',
        lat: null,
        lng: null,
      },
      items: [],
      events: [
        {
          from: 'ON_THE_WAY',
          to: 'FAILED',
          actorName: 'MOCK Kuryer',
          actorRole: 'COURIER',
          note: null,
          meta: { failReason: 'CLOSED' },
          at: failure.at,
        },
      ],
      subtotal: 108_000,
      discount: 0,
      paymentStatus: 'UNPAID',
      comment: null,
      rejectReason: null,
      failure,
      agentName: 'AGENT',
      courier: null,
      offlineCreatedAt: null,
      receiptCode: null,
      version: 7,
      allowedTransitions: [],
      canEdit: false,
      priceChanges: [],
    };
    const api = mockApi({
      ...catalogRoutes(),
      'GET /orders/failed': () =>
        json({
          items: [
            {
              id: ID,
              number: order.number,
              invoiceNo: 4,
              shopName: order.shopName,
              shopPhone: null,
              agentName: 'AGENT',
              total: order.total,
              deliveryDate: order.deliveryDate,
              failure,
            },
          ],
        }),
      [`GET /orders/${ID}`]: () => json(order),
      [`POST /orders/${ID}/reschedule`]: () =>
        json({
          ...order,
          failure: { ...failure, rescheduledTo: '2026-12-23', rescheduledBy: 'AGENT' },
        }),
    });
    start(`/orders/${ID}`);
    expect(await screen.findByRole('heading', { name: 'Yetkazilmadi' })).toBeTruthy();
    expect(screen.getAllByText('Magazin yopiq edi').length).toBeGreaterThan(0);
    expect(screen.getByText('Bekor qilishni faqat admin qila oladi.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Bekor qilish' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Qayta yuborish' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ertaga' }));
    fireEvent.click(screen.getByRole('button', { name: /ga yuborish$/ }));
    await waitFor(() => {
      expect(api.calls.some((c) => c.path.endsWith('/reschedule'))).toBe(true);
    });
    const post = api.calls.find((c) => c.path.endsWith('/reschedule'));
    expect(post?.body).toMatchObject({ version: 7 });
    expect(post?.headers.get('If-Match')).toBe('7');
    // Holat FAILED qoladi — "Qayta yuborildi" va ombor kutilmoqda.
    expect(await screen.findByText('Qayta yuborildi: 23.12.2026')).toBeTruthy();
    expect(screen.getByRole('button', { name: "Kunni o'zgartirish" })).toBeTruthy();
  });
});
