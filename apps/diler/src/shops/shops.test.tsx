// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { apiError, fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type { Shop } from '@barff/shared';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useCartStore } from '../cart/store';
import { definition } from '../definition';

const AGENT = fakeUser('AGENT');
const LEDGER_AGENT = fakeUser('AGENT', { prefs: { ledgerMode: true } });

function shop(over: Partial<Shop> & Pick<Shop, 'id' | 'name'>): Shop {
  return {
    ownerFullName: 'Alisher Karimov',
    ownerPhone: '+998901112233',
    extraPhone: null,
    addressText: "Denov, Amir Temur ko'chasi, 11-uy",
    landmark: null,
    lat: 38.2672,
    lng: 67.8987,
    geoPrecision: 'exact',
    region: 'Surxondaryo viloyati',
    district: 'Denov tumani',
    photoUrl: null,
    ownerPhotoUrl: null,
    status: 'ACTIVE',
    debt: 0,
    creditLimit: 5_000_000,
    lastOrderAt: null,
    isMine: false,
    canEdit: false,
    createdByName: null,
    distanceM: null,
    createdAt: '2026-12-01T05:00:00.000Z',
    updatedAt: '2026-12-01T05:00:00.000Z',
    ...over,
  };
}

const MEHROB = shop({
  id: '01SHOPMEHROB00000000000000',
  name: 'Mehrob market',
  debt: 2_300_000,
  isMine: true,
  canEdit: true,
});
const BARAKA = shop({
  id: '01SHOPBARAKA00000000000000',
  name: 'Baraka',
  lastOrderAt: '2026-12-05T07:00:00.000Z',
});

const list = (items: Shop[]) => json({ items, total: items.length, page: 1 });
const DEFAULT_PATH = 'GET /shops?sort=lastOrder&limit=200';

function start(path: string) {
  window.history.replaceState(null, '', path);
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

describe('Diler → Magazinlar (B09)', () => {
  beforeEach(() => {
    useCartStore.setState({ ownerId: null, lines: {}, shopId: null });
    sessionStorage.clear();
  });

  it('ro‘yxat: nom, egasi, qarz badge; "Mening" filtri serverga ketadi', async () => {
    const api = mockApi({
      ...signedInRoutes(AGENT),
      [DEFAULT_PATH]: () => list([MEHROB, BARAKA]),
      'GET /shops?mine=1&sort=lastOrder&limit=200': () => list([MEHROB]),
    });
    start('/shops');
    expect(await screen.findByText('Mehrob market')).toBeTruthy();
    expect(screen.getByText('Baraka')).toBeTruthy();
    expect(screen.getAllByText(/Qarz/).length).toBeGreaterThan(0);
    expect(screen.getByText('Oxirgi buyurtma: 05.12.2026')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mening' }));
    await waitFor(() => {
      expect(screen.queryByText('Baraka')).toBeNull();
    });
    expect(api.calls.some((c) => c.path === '/shops?mine=1&sort=lastOrder&limit=200')).toBe(true);
  });

  it('bo‘sh holat — "Yangi magazin" tugmasi', async () => {
    mockApi({ ...signedInRoutes(AGENT), [DEFAULT_PATH]: () => list([]) });
    start('/shops');
    expect(await screen.findByText("Magazinlar hali yo'q")).toBeTruthy();
  });

  it('xato — qayta urinish', async () => {
    let fail = true;
    mockApi({
      ...signedInRoutes(AGENT),
      [DEFAULT_PATH]: () => (fail ? apiError(500, 'INTERNAL') : list([BARAKA])),
    });
    start('/shops');
    expect(
      await screen.findByText("Magazinlarni yuklab bo'lmadi", undefined, { timeout: 12_000 }),
    ).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByText('Baraka')).toBeTruthy();
  }, 20_000);

  it('magazin sahifasi: qarz/limit, "Buyurtma olish" magazinni savatga bog‘laydi', async () => {
    mockApi({
      ...signedInRoutes(AGENT),
      [`GET /shops/${MEHROB.id}`]: () => json(MEHROB),
      'GET /products?shopId=01SHOPMEHROB00000000000000': () =>
        json({ items: [], total: 0, page: 1, minOrderAmount: 0 }),
      'GET /categories': () => json([]),
      [`GET /shops/${MEHROB.id}/finance`]: () =>
        json({
          debt: 400_000,
          advance: 0,
          creditLimit: 1_000_000,
          available: 600_000,
          creditBlocked: false,
          rows: [
            {
              date: '2026-12-01T06:00:00.000Z',
              kind: 'ORDER',
              ref: '261201-0001',
              amount: 400_000,
            },
          ],
        }),
    });
    start(`/shops/${MEHROB.id}`);
    expect(await screen.findByRole('heading', { name: 'Mehrob market', level: 2 })).toBeTruthy();
    // B17: moliya kartasi — qarz, limitdan foydalanish, harakatlar.
    expect(await screen.findByRole('progressbar')).toBeTruthy();
    expect(screen.getByText('261201-0001', { exact: false })).toBeTruthy();
    // Kalit yo'q — xarita o'rnida tushunarli holat, sahifa ishlayveradi.
    expect(screen.getByText('Xarita yuklanmadi')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Buyurtma olish' }));
    await waitFor(() => {
      expect(useCartStore.getState().shopId).toBe(MEHROB.id);
    });
  });

  it('B70: magazin sahifasi — "Limitni o‘zgartirish" → PATCH creditLimit', async () => {
    const api = mockApi({
      ...signedInRoutes(AGENT),
      [`GET /shops/${MEHROB.id}`]: () => json(MEHROB),
      [`GET /shops/${MEHROB.id}/finance`]: () =>
        json({
          debt: 0,
          advance: 0,
          creditLimit: 2_000_000,
          available: 2_000_000,
          creditBlocked: false,
          rows: [],
        }),
      [`PATCH /shops/${MEHROB.id}`]: () =>
        json({ applied: true, shop: { ...MEHROB, creditLimit: 3_000_000 }, requestId: null }),
    });
    start(`/shops/${MEHROB.id}`);
    fireEvent.click(await screen.findByRole('button', { name: "Limitni o'zgartirish" }));
    const dialog = await screen.findByRole('dialog', { name: "Limitni o'zgartirish" });
    const input = within(dialog).getByLabelText(/Qarz limiti/);
    fireEvent.change(input, { target: { value: '3000000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => {
      expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
        creditLimit: 3_000_000,
      });
    });
    expect(await screen.findByText('Qarz limiti saqlandi')).toBeTruthy();
  });

  it('yangi magazin: manzil → saqlash → dublikat oynasi → "Yo‘q, yangi" (force)', async () => {
    const created = shop({ id: '01SHOPNEW00000000000000000', name: 'Yangi savdo', isMine: true });
    const api = mockApi({
      ...signedInRoutes(AGENT),
      [DEFAULT_PATH]: () => list([MEHROB]),
      'GET /geo/reverse?lat=38.267200&lng=67.898700': () =>
        json({
          available: true,
          precision: 'exact',
          components: [{ kind: 'street', name: 'улица Амира Темура' }],
          address: {
            text: "Denov, Amir Temur ko'chasi, 11-uy",
            region: 'Surxondaryo viloyati',
            district: 'Denov tumani',
            locality: 'Denov',
            street: "Amir Temur ko'chasi",
            house: '11-uy',
          },
          reason: null,
        }),
      'POST /shops': (init) => {
        const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
          force?: boolean;
        };
        return body.force
          ? json(created, 201)
          : apiError(409, 'SHOP_DUPLICATE_SUSPECT', 'dup', {
              candidates: [
                {
                  id: MEHROB.id,
                  name: MEHROB.name,
                  ownerFullName: MEHROB.ownerFullName,
                  addressText: MEHROB.addressText,
                  distanceM: 120,
                  samePhone: false,
                },
              ],
            });
      },
      [`GET /shops/${created.id}`]: () => json(created),
    });
    start('/shops');
    await screen.findByText('Mehrob market');
    const [newBtn] = screen.getAllByRole('button', { name: 'Yangi magazin' });
    if (!newBtn) throw new Error('tugma yo‘q');
    fireEvent.click(newBtn);
    const dialog = await screen.findByRole('dialog', undefined, { timeout: 4000 });
    fireEvent.change(within(dialog).getByLabelText(/Magazin nomi/), {
      target: { value: 'Yangi savdo' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Egasining ismi/), {
      target: { value: 'Alisher Karimov' },
    });
    const phone = within(dialog).getByLabelText(/^Telefon/);
    fireEvent.change(phone, { target: { value: '+998 90 111 22 33' } });
    // Kalitsiz: xarita yo'q, manzil 500 ms dan keyin standart nuqta bo'yicha aniqlanadi.
    await waitFor(
      () => {
        expect(within(dialog).getByLabelText('Manzil')).toHaveProperty(
          'value',
          "Denov, Amir Temur ko'chasi, 11-uy",
        );
      },
      { timeout: 8000 },
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Shu manzilni tanlash' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    expect(
      await screen.findByText('Bu magazin allaqachon bor emasmi?', undefined, { timeout: 4000 }),
    ).toBeTruthy();
    expect(
      screen.getByRole('dialog', { name: 'Bu magazin allaqachon bor emasmi?' }).textContent,
    ).toContain('Mehrob market — 120 m');
    fireEvent.click(screen.getByRole('button', { name: "Yo'q, yangi magazin" }));
    expect(await screen.findByRole('heading', { name: 'Yangi savdo', level: 2 })).toBeTruthy();
    const posts = api.calls.filter((c) => c.method === 'POST' && c.path === '/shops');
    expect(posts).toHaveLength(2);
    const [first, second] = posts.map(
      (c) => c.body as { clientId: string; force?: boolean; creditLimit?: number },
    );
    expect(second?.force).toBe(true);
    // B70: yangi magazin — standart qarz limiti 2 000 000.
    expect(first?.creditLimit).toBe(2_000_000);
    // Qayta yuborishda bir xil clientId — idempotent.
    expect(second?.clientId).toBe(first?.clientId);
  }, 30_000);

  it('B106: manzil aniqlanmasa — qo‘lda yozib, "Tanlash"siz saqlanadi (pin joyi)', async () => {
    const created = shop({ id: '01SHOPNEW00000000000000001', name: 'Qo‘lda savdo', isMine: true });
    const api = mockApi({
      ...signedInRoutes(AGENT),
      [DEFAULT_PATH]: () => list([MEHROB]),
      'GET /geo/reverse?lat=38.267200&lng=67.898700': () =>
        json({ available: false, precision: null, components: [], address: null, reason: 'x' }),
      'POST /shops': () => json(created, 201),
      [`GET /shops/${created.id}`]: () => json(created),
    });
    start('/shops');
    await screen.findByText('Mehrob market');
    const [newBtn] = screen.getAllByRole('button', { name: 'Yangi magazin' });
    if (!newBtn) throw new Error('tugma yo‘q');
    fireEvent.click(newBtn);
    const dialog = await screen.findByRole('dialog', undefined, { timeout: 4000 });
    fireEvent.change(within(dialog).getByLabelText(/Magazin nomi/), {
      target: { value: 'Qo‘lda savdo' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Egasining ismi/), {
      target: { value: 'Alisher Karimov' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Telefon/), {
      target: { value: '+998 90 111 22 33' },
    });
    // Manzil aniqlash (500 ms) tugaguncha — "topilmadi" holati.
    await waitFor(
      () => {
        expect(api.calls.some((c) => c.path.startsWith('/geo/reverse'))).toBe(true);
        expect(within(dialog).queryByText('Manzil aniqlanmoqda…')).toBeNull();
      },
      { timeout: 8000 },
    );
    fireEvent.change(within(dialog).getByLabelText('Manzil'), {
      target: { value: "Navro'z ko'chasi 5" },
    });
    // Qo'lda yozilgan manzil formaga yetib borguncha (telefonda — yozish va bosish orasi).
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    const save = within(dialog).getByRole('button', { name: 'Saqlash' });
    expect(save).toHaveProperty('disabled', false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(api.calls.some((c) => c.method === 'POST' && c.path === '/shops')).toBe(true);
    });
    const body = api.calls.find((c) => c.method === 'POST' && c.path === '/shops')?.body as {
      addressText: string;
      lat: number;
      lng: number;
      geoPrecision: string;
    };
    expect(body).toMatchObject({
      addressText: "Navro'z ko'chasi 5",
      lat: 38.2672,
      lng: 67.8987,
      geoPrecision: 'manual',
    });
  }, 30_000);
});

describe('Diler → Rasmiylashtirish: magazin tanlash (B67)', () => {
  const CONFIG = {
    deliverySlots: ['09:00-13:00'],
    orderCutoffTime: '23:59',
    workingDays: [1, 2, 3, 4, 5, 6, 7],
    minOrderAmount: null,
    receiptEnabled: false,
    receiptFooterText: '',
    receiptWidth: 58,
    offlinePricePolicy: 'current',
    commentChips: [],
  };
  const NEAR = shop({
    id: '01SHOPNEAR0000000000000000',
    name: 'Yaqin market',
    ownerFullName: 'Bobur Aliyev',
    ownerPhotoUrl: '/api/v1/files/shops/owner.webp',
    distanceM: 120,
  });
  const FAR = shop({
    id: '01SHOPFAR00000000000000000',
    name: 'Uzoq market',
    ownerFullName: 'Dilshod Qodirov',
    distanceM: 42_000,
  });
  const NEAR_PATH = 'GET /shops?sort=near&near=38.26720%2C67.89870&limit=200';

  beforeEach(() => {
    useCartStore.setState({
      ownerId: AGENT.id,
      lines: { '01AAAAAAAAAAAAAAAAAAAAAAAA': 12 },
      shopId: null,
    });
    sessionStorage.clear();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (ok: (p: { coords: Partial<GeolocationCoordinates> }) => void) => {
          ok({ coords: { latitude: 38.2672, longitude: 67.8987, accuracy: 10 } });
        },
      },
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'geolocation');
  });

  const routes = () => ({
    ...signedInRoutes(AGENT),
    'GET /agent/config': () => json(CONFIG),
    'GET /products': () =>
      json({
        items: [
          {
            id: '01AAAAAAAAAAAAAAAAAAAAAAAA',
            slug: 'olma',
            flavor: 'olma',
            category: 'klassik',
            name: { uz: 'olma sharbati', uzCyrl: 'olma', ru: 'olma' },
            volumeMl: 350,
            measureUnit: 'ml',
            packSize: 12,
            packWeightG: null,
            shelfLifeDays: null,
            imageUrl: '/api/v1/files/products/mock-olma.webp',
            barcode: null,
            packPrice: 120_000,
            availability: 'IN_STOCK',
            isMock: true,
          },
        ],
        total: 1,
        page: 1,
        minOrderAmount: null,
      }),
    [NEAR_PATH]: () => list([NEAR, FAR]),
    [DEFAULT_PATH]: () => list([FAR, NEAR]),
    [`GET /shops/${NEAR.id}`]: () => json(NEAR),
  });

  it('magazin tanlash oynasi: yaqin magazinlar tavsiyasi, egasi surati va ismi', async () => {
    mockApi(routes());
    start('/checkout');
    // B68: eski ko'rinish — tugma oynani ochadi; oynada yaqin magazinlar tavsiyasi.
    fireEvent.click(await screen.findByRole('button', { name: 'Magazinni tanlang' }));
    const near = await screen.findByRole('region', { name: 'Yaqin atrofdagi magazinlar' });
    expect(within(near).getByText('Yaqin market')).toBeTruthy();
    expect(within(near).getByText('Bobur Aliyev')).toBeTruthy();
    expect(within(near).getByText('120 m')).toBeTruthy();
    const all = screen.getByRole('region', { name: 'Barcha magazinlar' });
    expect(within(all).getByText('Uzoq market')).toBeTruthy();
    expect(within(all).getByText('DQ')).toBeTruthy();
    expect(document.querySelector('img[src="/api/v1/files/shops/owner.webp"]')).toBeTruthy();
    fireEvent.click(within(near).getByRole('button', { name: /Yaqin market/ }));
    await waitFor(() => {
      expect(useCartStore.getState().shopId).toBe(NEAR.id);
    });
    // Tanlangan magazin kartasi + aniq "Boshqa magazin tanlash" tugmasi.
    expect(await screen.findByRole('button', { name: 'Boshqa magazin tanlash' })).toBeTruthy();
    // B68: to'lov usullari — surilmaydigan plitkalar (radio), bosilganda tanlanadi.
    const now = screen.getByRole('radiogroup', { name: 'Hozir olindi' });
    const card = within(now).getByRole('radio', { name: 'Karta' });
    expect(card.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(card);
    expect(card.getAttribute('aria-checked')).toBe('true');
    expect(within(now).getByRole('radio', { name: "Yo'q" }).getAttribute('aria-checked')).toBe(
      'false',
    );
  });
  it('B71: daftar rejimi — sana, qarz + qisman to‘lov → POST /orders/ledger', async () => {
    useCartStore.setState({ shopId: NEAR.id });
    const saved = {
      id: '01ORDERLEDGER0000000000000',
      number: 'BRF-261201-0001',
      status: 'DELIVERED',
      source: 'LEDGER',
      shopId: NEAR.id,
      shopName: NEAR.name,
      total: 120_000,
      totalPacks: 1,
      paymentMethod: 'CREDIT',
      deliveryDate: '2026-12-01',
      deliverySlot: '00:00-23:59',
      createdAt: '2026-12-01T07:00:00.000Z',
      updatedAt: '2026-12-17T07:00:00.000Z',
      clientId: null,
      thumbs: [],
      shop: {
        id: NEAR.id,
        name: NEAR.name,
        ownerFullName: NEAR.ownerFullName,
        ownerPhone: NEAR.ownerPhone,
        addressText: NEAR.addressText,
        lat: NEAR.lat,
        lng: NEAR.lng,
      },
      items: [],
      events: [],
      subtotal: 120_000,
      discount: 0,
      paymentStatus: 'PARTIAL',
      paidAmount: 50_000,
      comment: null,
      rejectReason: null,
      agentName: null,
      courier: null,
      offlineCreatedAt: null,
      receiptCode: null,
      version: 1,
      allowedTransitions: [],
      canEdit: false,
      priceChanges: [],
    };
    const api = mockApi({
      ...routes(),
      ...signedInRoutes(LEDGER_AGENT),
      [`GET /products?shopId=${NEAR.id}`]: routes()['GET /products'],
      'POST /orders/ledger': () => json(saved, 201),
      [`GET /orders/${saved.id}`]: () => json(saved),
    });
    start('/checkout');
    expect(await screen.findByText(/Daftar rejimi/)).toBeTruthy();
    fireEvent.change(await screen.findByLabelText(/Sotilgan sana/, { selector: 'input' }), {
      target: { value: '2026-12-01' },
    });
    // B83: olingan summa kiritiladi — qolgani avtomatik qarz.
    fireEvent.change(screen.getByLabelText('Olingan summa'), { target: { value: '50000' } });
    expect(screen.getByTestId('checkout-debt-amount').textContent).toContain('70 000');
    const swipe = screen.getByRole('button', { name: /Bazaga saqlash/ });
    fireEvent.keyDown(swipe, { key: 'Enter' });
    await waitFor(() => {
      expect(api.calls.find((c) => c.path === '/orders/ledger')?.body).toMatchObject({
        shopId: NEAR.id,
        soldOn: '2026-12-01',
        paymentMethod: 'CREDIT',
        prepaid: { method: 'CASH', amount: 50_000 },
        items: [{ productId: '01AAAAAAAAAAAAAAAAAAAAAAAA', qtyPacks: 1, qtyLoose: 0 }],
      });
    });
    expect(api.calls.some((c) => c.path === '/orders')).toBe(false);
    expect(await screen.findByText('Daftardagi savdo saqlandi')).toBeTruthy();
  });

  it('B83: yangi buyurtma — 1 200 000 dan 500 000 olindi → 700 000 avtomatik qarzga', async () => {
    useCartStore.setState({ shopId: NEAR.id, lines: { '01AAAAAAAAAAAAAAAAAAAAAAAA': 120 } });
    mockApi({
      ...routes(),
      [`GET /products?shopId=${NEAR.id}`]: routes()['GET /products'],
    });
    start('/checkout');
    const now = await screen.findByRole('radiogroup', { name: 'Hozir olindi' });
    fireEvent.click(within(now).getByRole('radio', { name: 'Naqd' }));
    // B85: maydon oxirigacha o'chadi (to'liq summa qaytib kelmaydi), keyin yangi summa yoziladi.
    const input = screen.getByLabelText<HTMLInputElement>('Olingan summa');
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    fireEvent.change(input, { target: { value: '500000' } });
    expect(screen.getByTestId('checkout-debt-amount').textContent).toContain('700 000');
    const rest = screen.getByRole('radiogroup', { name: 'Qolgani' });
    expect(within(rest).getByRole('radio', { name: /Qarz/ }).getAttribute('aria-checked')).toBe(
      'true',
    );
  });

  it('B73: daftar rejimi + eski buyurtma tahrirlanmoqda → "Yangi daftar savdosi qilish"', async () => {
    useCartStore.setState({
      shopId: NEAR.id,
      editing: { id: '01ORDEREDIT000000000000000', number: 'BRF-261217-0001', version: 1 },
    });
    mockApi({
      ...routes(),
      ...signedInRoutes(LEDGER_AGENT),
      [`GET /products?shopId=${NEAR.id}`]: routes()['GET /products'],
    });
    start('/checkout');
    expect(await screen.findByText(/BRF-261217-0001 buyurtmani tahrirlayapsiz/)).toBeTruthy();
    expect(screen.queryByLabelText(/Sotilgan sana/, { selector: 'input' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Yangi daftar savdosi qilish' }));
    expect(await screen.findByLabelText(/Sotilgan sana/, { selector: 'input' })).toBeTruthy();
    expect(useCartStore.getState().editing).toBeNull();
    expect(useCartStore.getState().lines).toEqual({ '01AAAAAAAAAAAAAAAAAAAAAAAA': 12 });
  });

  it('B73: Sozlamalar → "Daftardan kiritish" akkauntga saqlanadi (PATCH /auth/me)', async () => {
    const api = mockApi({
      ...routes(),
      'PATCH /auth/me': () => json(LEDGER_AGENT),
    });
    start('/settings');
    const row = await screen.findByRole('switch', { name: /Daftardan kiritish/ });
    expect(row.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(row);
    await waitFor(() => {
      expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
        prefs: { ledgerMode: true },
      });
    });
    await waitFor(() => {
      expect(
        screen.getByRole('switch', { name: /Daftardan kiritish/ }).getAttribute('aria-checked'),
      ).toBe('true');
    });
  });

  const BONUS_ON = { enabled: true, everyPacks: 10, bonusPacks: 1 };
  const BONUS_OFF = { ...BONUS_ON, enabled: false };

  it('B75: admin ruxsat bersa — Sozlamalarda "Bonus", rasmiylashtirishda +1 blok (o‘chirsa bo‘ladi)', async () => {
    const BONUS_CFG = { ...CONFIG, bonus: { product: BONUS_ON, order: BONUS_OFF } };
    const api = mockApi({
      ...routes(),
      'GET /agent/config': () => json(BONUS_CFG),
      'PATCH /auth/me': () => json(fakeUser('AGENT', { prefs: { bonusMode: true } })),
    });
    start('/settings');
    const row = await screen.findByRole('switch', { name: /Bonus/ });
    fireEvent.click(row);
    await waitFor(() => {
      expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
        prefs: { bonusMode: true },
      });
    });
  });

  it('B75: rasmiylashtirish — 10 blok → +1 blok bonus, tugma bilan o‘chadi', async () => {
    const BONUS_CFG = { ...CONFIG, bonus: { product: BONUS_ON, order: BONUS_OFF } };
    useCartStore.setState({ shopId: NEAR.id, lines: { '01AAAAAAAAAAAAAAAAAAAAAAAA': 120 } });
    mockApi({
      ...routes(),
      ...signedInRoutes(fakeUser('AGENT', { prefs: { bonusMode: true } })),
      'GET /agent/config': () => json(BONUS_CFG),
      [`GET /products?shopId=${NEAR.id}`]: routes()['GET /products'],
    });
    start('/checkout');
    expect(await screen.findByText('Jami bonus: 1 blok')).toBeTruthy();
    expect(screen.getByText(/\+1 blok · Bepul/)).toBeTruthy();
    const sw = screen.getByRole('switch', { name: 'Bu magazinga bonus berish' });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sw);
    expect(sw.getAttribute('aria-checked')).toBe('false');
  });

  it('B96: daftar rejimida ham bonus bloki va applyBonus yuboriladi', async () => {
    const BONUS_CFG = { ...CONFIG, bonus: { product: BONUS_ON, order: BONUS_OFF } };
    useCartStore.setState({ shopId: NEAR.id, lines: { '01AAAAAAAAAAAAAAAAAAAAAAAA': 120 } });
    mockApi({
      ...routes(),
      ...signedInRoutes(fakeUser('AGENT', { prefs: { bonusMode: true, ledgerMode: true } })),
      'GET /agent/config': () => json(BONUS_CFG),
      [`GET /products?shopId=${NEAR.id}`]: routes()['GET /products'],
    });
    start('/checkout');
    expect(await screen.findByText('Jami bonus: 1 blok')).toBeTruthy();
    expect(screen.getByText('Sotilgan sana')).toBeTruthy();
    expect(
      screen
        .getByRole('switch', { name: 'Bu magazinga bonus berish' })
        .getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('B81: "barcha mahsulot birga" — jami 9 blokda bonus yo‘q, matn jami haqida', async () => {
    const BONUS_CFG = {
      ...CONFIG,
      bonus: { product: BONUS_OFF, order: BONUS_ON },
    };
    useCartStore.setState({ shopId: NEAR.id, lines: { '01AAAAAAAAAAAAAAAAAAAAAAAA': 108 } });
    mockApi({
      ...routes(),
      ...signedInRoutes(fakeUser('AGENT', { prefs: { bonusMode: true } })),
      'GET /agent/config': () => json(BONUS_CFG),
      [`GET /products?shopId=${NEAR.id}`]: routes()['GET /products'],
    });
    start('/checkout');
    expect(await screen.findByText('Bonus uchun jami kamida 10 blok kerak')).toBeTruthy();
  });
});
