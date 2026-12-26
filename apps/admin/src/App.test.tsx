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
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { definition } from './definition';

function start(path = '/') {
  window.history.replaceState(null, '', path);
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

describe('BARFF Admin', () => {
  it('kirmagan — login sahifasi ilova nomi bilan', async () => {
    mockApi(anonymousRoutes());
    start();
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeTruthy();
    expect(screen.getAllByText('BARFF Admin').length).toBeGreaterThan(0);
  });

  it('ADMIN — menyu (pastki panel)', async () => {
    mockApi(signedInRoutes(fakeUser('ADMIN')));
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
    // B115: "Ko'proq" o'rniga 5-bo'lim — Analitika; qolganlari sarlavhadagi uch chiziqcha menyusida.
    expect(labels).toEqual([
      'Boshqaruv paneli',
      'Buyurtmalar',
      'Qarzlar',
      'Yetkazish',
      'Analitika',
    ]);
  });

  it('B115: uch chiziqcha — o‘ng menyu paneli, qidiruv va bo‘limga o‘tish', async () => {
    mockApi(signedInRoutes(fakeUser('ADMIN')));
    start();
    fireEvent.click(await screen.findByRole('button', { name: "Ko'proq" }));
    const dialog = await screen.findByRole('dialog', { name: 'BARFF' });
    expect(within(dialog).getByRole('link', { name: /Telegram bot/ })).toBeTruthy();
    fireEvent.change(within(dialog).getByRole('searchbox', { name: 'Bo‘limni qidirish' }), {
      target: { value: 'magazin' },
    });
    expect(within(dialog).queryByRole('link', { name: /Telegram bot/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole('link', { name: /Magazinlar/ }));
    await waitFor(() => {
      expect(window.location.pathname).toBe('/shops');
    });
  });

  it('boshqa rol (AGENT) — kirish oynasi (B60)', async () => {
    mockApi(signedInRoutes(fakeUser('AGENT')));
    start();
    // B60: alohida "boshqa ilova" oynasi yo'q — kirish oynasi.
    await waitFor(() => {
      expect(window.location.pathname).toBe('/login');
    });
    expect(screen.queryByText(/Bu ilova/)).toBeNull();
  });

  it('VENDOR (SMY) — admin ilovasiga kira olmaydi', async () => {
    mockApi(signedInRoutes(fakeUser('VENDOR')));
    start();
    // B60: alohida "boshqa ilova" oynasi yo'q — kirish oynasi.
    await waitFor(() => {
      expect(window.location.pathname).toBe('/login');
    });
    expect(screen.queryByText(/Bu ilova/)).toBeNull();
  });

  it('B64: SMY yashirgan bo‘lsa — Obuna sahifasi ochilmaydi (bosh sahifaga qaytadi)', async () => {
    mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /license/status': () =>
        json({
          state: 'ACTIVE',
          reason: 'PAID',
          paidUntil: '2027-01-31T18:59:59.000Z',
          daysLeft: 20,
          graceEndsAt: '2027-02-03T18:59:59.000Z',
          graceDaysLeft: null,
          fee: { monthlyFee: 1_500_000, plan: 'Standart (MOCK)' },
          recentPayments: [],
          subscriptionNavHidden: true,
        }),
      'GET /license/payments': () => json({ items: [] }),
    });
    start('/subscription');
    await waitFor(() => {
      expect(window.location.pathname).toBe('/');
    });
    expect(screen.queryByRole('link', { name: 'Obuna' })).toBeNull();
  });

  it('Obuna sahifasi: holat, aloqa, to‘lovlar (faqat ko‘rish)', async () => {
    mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /license/status': () =>
        json({
          state: 'ACTIVE',
          reason: 'PAID',
          paidUntil: '2027-01-31T18:59:59.000Z',
          daysLeft: 20,
          graceEndsAt: '2027-02-03T18:59:59.000Z',
          graceDaysLeft: null,
          fee: { monthlyFee: 1_500_000, plan: 'Standart (MOCK)' },
          recentPayments: [],
          subscriptionNavHidden: false,
        }),
      'GET /license/payments': () =>
        json({
          items: [
            {
              id: '01PAY000000000000000000000',
              amount: 1_500_000,
              months: 1,
              method: 'TRANSFER',
              paidAt: '2026-12-01T07:00:00.000Z',
              periodFrom: '2027-01-01',
              periodTo: '2027-01-31',
              note: null,
              createdAt: '2026-12-01T07:00:00.000Z',
            },
          ],
        }),
    });
    start('/subscription');
    expect(await screen.findByText('31.01.2027 gacha')).toBeTruthy();
    expect(screen.getByText('Faol')).toBeTruthy();
    expect(await screen.findByText(/01\.01\.2027 – 31\.01\.2027/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Kvitansiya/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /\+998917111911/ }).getAttribute('href')).toBe(
      'tel:+998917111911',
    );
    expect(screen.queryByRole('button', { name: /Uzaytirish/ })).toBeNull();
  });

  describe('Katalog (B08)', () => {
    const name = (uz: string) => ({ uz, uzCyrl: uz, ru: uz });
    const item = (id: string, title: string, packPrice: number | null) => ({
      productId: id,
      name: name(title),
      flavor: 'olma',
      volumeMl: 350,
      measureUnit: 'ml',
      packSize: 12,
      imageUrl: '/files/mock/olma.webp',
      isActive: true,
      packPrice,
    });
    const lists = [
      { id: 1, name: 'Standart', isDefault: true, shopCount: 3, pricedCount: 2 },
      { id: 2, name: 'Ulgurji', isDefault: false, shopCount: 1, pricedCount: 1 },
    ];
    const priceRoutes = () => ({
      'GET /admin/price-lists': () => json(lists),
      'GET /admin/price-lists/1/items': () =>
        json({
          priceList: lists[0],
          items: [item('P1', 'Olma sharbati', 120_000), item('P2', 'Gilos sharbati', 150_000)],
        }),
      'GET /admin/price-lists/2/items': () =>
        json({
          priceList: lists[1],
          items: [item('P1', 'Olma sharbati', 110_000), item('P2', 'Gilos sharbati', null)],
        }),
      'PUT /admin/price-lists/2/items': () => json({ updated: 1 }),
    });

    it('Narxlar: katakni tahrirlash → faqat o‘zgargan narx PUT bilan yuboriladi', async () => {
      const api = mockApi({ ...signedInRoutes(fakeUser('ADMIN')), ...priceRoutes() });
      start('/price-lists');
      const cell = await screen.findByRole('textbox', { name: 'Gilos sharbati — Ulgurji' });
      expect((cell as HTMLInputElement).value).toBe('');
      fireEvent.change(cell, { target: { value: '140 000' } });
      expect(await screen.findByText("1 ta o'zgarish")).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Saqlash' }));
      await waitFor(() => {
        const put = api.calls.find((c) => c.method === 'PUT');
        expect(put?.path).toBe('/admin/price-lists/2/items');
        expect(put?.body).toEqual({ items: [{ productId: 'P2', packPrice: 140_000 }] });
      });
    });

    it('Narxlar: noto‘g‘ri qiymat — saqlash o‘chiq', async () => {
      mockApi({ ...signedInRoutes(fakeUser('MANAGER')), ...priceRoutes() });
      start('/price-lists');
      const cell = await screen.findByRole('textbox', { name: 'Olma sharbati — Standart' });
      fireEvent.change(cell, { target: { value: '12a' } });
      expect(await screen.findByText(/1 ta katakda xato/)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Saqlash' }).hasAttribute('disabled')).toBe(true);
    });

    it('Narxlar: direktor (OWNER) — faqat ko‘rish', async () => {
      mockApi({ ...signedInRoutes(fakeUser('OWNER')), ...priceRoutes() });
      start('/price-lists');
      expect(await screen.findByText(/^120 000 so.m$/)).toBeTruthy();
      expect(screen.getByText("Faqat ko'rish")).toBeTruthy();
      expect(screen.queryAllByRole('textbox')).toHaveLength(0);
      expect(screen.queryByRole('button', { name: 'Narx turi' })).toBeNull();
    });

    it('Narxlar: xato — qayta urinish tugmasi', async () => {
      mockApi({
        ...signedInRoutes(fakeUser('ADMIN')),
        'GET /admin/price-lists': () => apiError(500, 'INTERNAL'),
      });
      start('/price-lists');
      // retry: 1 — bitta qayta urinishdan keyin xato holati.
      expect(
        await screen.findByText("Narxlarni yuklab bo'lmadi", undefined, { timeout: 4000 }),
      ).toBeTruthy();
      expect(screen.getByRole('button', { name: /Qayta urinish/ })).toBeTruthy();
    });

    it('Yangi mahsulot formasi ochiladi', async () => {
      mockApi({
        ...signedInRoutes(fakeUser('ADMIN')),
        'GET /categories': () =>
          json([{ slug: 'juice', name: { uz: 'Sharbat', ru: 'Сок' }, sort: 1, icon: null }]),
      });
      start('/products/new');
      expect(await screen.findByRole('heading', { name: 'Yangi mahsulot' })).toBeTruthy();
    });

    it('B35: kategoriya yo‘q — «Umumiy» avtomatik; formadan yangi kategoriya qo‘shiladi', async () => {
      const api = mockApi({
        ...signedInRoutes(fakeUser('ADMIN')),
        'GET /categories': () => json([]),
        'POST /admin/categories': () =>
          json({ slug: 'ichimlik', name: { uz: 'Ichimlik', ru: 'Ichimlik' }, sort: 1, icon: null }),
      });
      start('/products/new');
      fireEvent.click(await screen.findByRole('button', { name: /Qo'shimcha sozlamalar/ }));
      expect(await screen.findByText(/Hali kategoriya yo‘q/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /Yangi kategoriya/ }));
      fireEvent.change(screen.getByLabelText('Kategoriya nomi'), {
        target: { value: 'Ichimlik' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Qo‘shish' }));
      await waitFor(() => {
        expect(
          api.calls.some((c) => c.method === 'POST' && c.path.endsWith('/admin/categories')),
        ).toBe(true);
      });
      expect(api.calls.find((c) => c.path.endsWith('/admin/categories'))?.body).toEqual({
        name: 'Ichimlik',
      });
    });

    it('B30: sodda forma — blok narxi ↔ dona narxi, litr → ml, PATCH tanasi', async () => {
      const product = {
        id: 'P1',
        slug: 'olma-1l',
        categorySlug: 'juice',
        name: { uz: 'Olma sharbati', uzCyrl: 'Олма шарбати', ru: 'Яблочный сок' },
        flavor: 'olma',
        volumeMl: 1000,
        measureUnit: 'ml',
        packSize: 12,
        packWeightG: null,
        costPrice: null,
        shelfLifeDays: null,
        sku: null,
        barcode: null,
        imageKey: 'products/olma.webp',
        imageUrl: '/files/products/olma.webp',
        isActive: true,
        sort: 0,
        isMock: false,
        defaultPackPrice: 120_000,
        stock: { onHand: 0, reserved: 0, available: 0, minLevel: 0, location: null },
        availability: 'OUT',
        updatedAt: '2026-12-14T00:00:00.000Z',
      };
      const api = mockApi({
        ...signedInRoutes(fakeUser('ADMIN')),
        'GET /categories': () => json([]),
        'GET /admin/products/P1': () => json(product),
        'PATCH /admin/products/P1': () => json(product),
      });
      start('/products/P1');
      const amount = await screen.findByLabelText(/Hajmi yoki og'irligi/);
      expect((amount as HTMLInputElement).value).toBe('1');
      expect(screen.getByRole('radio', { name: 'litr' }).getAttribute('aria-checked')).toBe('true');
      const unit = screen.getByLabelText<HTMLInputElement>('Dona narxi');
      expect(unit.value).toBe('10 000');
      // Dona narxi o'zgarsa — blok narxi qayta hisoblanadi
      fireEvent.change(unit, { target: { value: '11 000' } });
      expect(screen.getByLabelText<HTMLInputElement>('Blok narxi').value).toBe('132 000');
      fireEvent.change(amount, { target: { value: '1,5' } });
      // Qo'shimcha sozlamalar yopiq
      expect(screen.queryByLabelText(/SKU/)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Saqlash' }));
      await waitFor(() => {
        expect(api.calls.some((c) => c.method === 'PATCH')).toBe(true);
      });
      const body = api.calls.find((c) => c.method === 'PATCH')?.body;
      expect(body).toMatchObject({ volumeMl: 1500, measureUnit: 'ml', packPrice: 132_000 });
    });
  });
  it('B82: Bonus — ikki qoida alohida yoqiladi va saqlanadi', async () => {
    const OFF = { enabled: false, everyPacks: 10, bonusPacks: 1 };
    const api = mockApi({
      ...signedInRoutes(fakeUser('ADMIN')),
      'GET /admin/settings/bonus': () => json({ product: OFF, order: OFF }),
      'PUT /admin/settings/bonus': (init) =>
        json(JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as unknown),
    });
    start('/system-settings');
    const together = await screen.findByRole('switch', { name: 'Barcha mahsulot birga' });
    const each = screen.getByRole('switch', { name: 'Har mahsulot alohida' });
    fireEvent.click(together);
    expect(each.getAttribute('aria-checked')).toBe('false');
    const card = together.closest('section');
    if (!card) throw new Error('section yo‘q');
    fireEvent.change(within(card).getByLabelText('Har necha blokka'), {
      target: { value: '20' },
    });
    const save = within(card.closest('div') ?? document.body).getAllByRole('button', {
      name: 'Saqlash',
    })[0];
    if (!save) throw new Error('Saqlash yo‘q');
    fireEvent.click(save);
    await waitFor(() => {
      expect(api.calls.find((c) => c.method === 'PUT')?.body).toEqual({
        product: OFF,
        order: { enabled: true, everyPacks: 20, bonusPacks: 1 },
      });
    });
  });
});
