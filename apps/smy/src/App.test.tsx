// @vitest-environment jsdom
import { BarffApp, createBarffApp } from '@barff/core';
import { anonymousRoutes, fakeUser, json, mockApi, signedInRoutes } from '@barff/core/test';
import type { VendorRegion, VendorSubscription } from '@barff/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { definition } from './definition';

function start(path = '/') {
  window.history.replaceState(null, '', path);
  render(<BarffApp ctx={createBarffApp(definition, '/')} />);
}

function sub(over: Partial<VendorSubscription> = {}): VendorSubscription {
  return {
    state: 'ACTIVE',
    reason: 'PAID',
    paidUntil: '2027-01-31T18:59:59.000Z',
    daysLeft: 20,
    graceEndsAt: '2027-02-03T18:59:59.000Z',
    graceDaysLeft: null,
    installId: '01INSTALL00000000000000000',
    clientName: 'BARFF (MOCK)',
    plan: 'Standart (MOCK)',
    monthlyFee: 1_500_000,
    graceDays: 3,
    manualLock: false,
    lockReason: null,
    subscriptionNavHidden: false,
    updatedAt: '2026-12-01T07:00:00.000Z',
    events: [
      {
        id: '01EV0000000000000000000000',
        type: 'EXTENDED',
        meta: { note: 'Bank orqali' },
        createdAt: '2026-12-01T07:00:00.000Z',
      },
    ],
    ...over,
  };
}

function vendorRoutes(extra: Parameters<typeof mockApi>[0] = {}) {
  return {
    ...signedInRoutes(fakeUser('VENDOR')),
    'GET /vendor/subscription': () => json(sub()),
    'GET /about': () => json({ title: null, text: null, telegram: null, updatedAt: null }),
    'GET /vendor/payments': () => json({ items: [] }),
    'GET /vendor/usage': () =>
      json({
        shops: 42,
        agents: 7,
        activeUsers30d: 12,
        usersByRole: { ADMIN: 1, AGENT: 7 },
        ordersByMonth: [
          { month: '2026-11', count: 120 },
          { month: '2026-12', count: 80 },
        ],
      }),
    'GET /vendor/health': () =>
      json({
        version: '0.0.0',
        startedAt: '2026-12-08T00:00:00.000Z',
        uptimeSec: 7200,
        db: 'ok',
        errors24h: 0,
        lastMigration: '0004_b07_subscription',
      }),
    'GET /vendor/region': () => json(region()),
    'GET /vendor/setup-controls': () =>
      json({ mockPurge: true, fullReset: true, keyCreatedAt: null }),
    ...extra,
  };
}

function region(over: Partial<VendorRegion['settings']> = {}, ip = '213.230.64.10'): VendorRegion {
  const settings = {
    ipCheck: false,
    countries: { UZ: true, TJ: false, RU: false, OTHER: false },
    domainLock: true,
    mapUzOnly: true,
    ...over,
  };
  return {
    settings,
    you: { ip, country: 'UZ', host: 'diler.barff.uz' },
    youWouldBeBlocked: false,
    dataDate: '2026-12-19',
    blocked: [
      {
        at: '2026-12-19T07:00:00.000Z',
        ip: '5.8.1.1',
        country: 'TJ',
        host: 'diler.barff.uz',
        reason: 'COUNTRY',
        path: '/products',
      },
    ],
  };
}

describe('SMY Control', () => {
  it('kirmagan — login sahifasi ilova nomi bilan (B35: SMY belgisi yo‘q)', async () => {
    mockApi(anonymousRoutes());
    start();
    expect(await screen.findByRole('heading', { name: 'Kirish' })).toBeTruthy();
    expect(screen.getAllByText('SMY Control').length).toBeGreaterThan(0);
    expect(document.querySelector('[data-smy-mark]')).toBeNull();
  });

  it('VENDOR — menyu', async () => {
    mockApi(vendorRoutes());
    start();
    const nav = await screen.findByRole('navigation', { name: 'Asosiy menyu' });
    const labels = within(nav)
      .getAllByRole('link')
      .map((el) => el.textContent);
    expect(labels).toEqual(['Obuna', "To'lovlar", 'Statistika', 'Boshqaruv', 'Sozlamalar']);
  });

  it.each(['ADMIN', 'AGENT', 'OWNER'] as const)(
    'boshqa rol (%s) — SMY ilovasiga kira olmaydi',
    async (role) => {
      mockApi(signedInRoutes(fakeUser(role)));
      start();
      // B60: alohida "boshqa ilova" oynasi yo'q — kirish oynasi.
      await waitFor(() => {
        expect(window.location.pathname).toBe('/login');
      });
      expect(screen.queryByText(/Bu ilova/)).toBeNull();
    },
  );

  it('Obuna: holat, hodisalar; uzaytirish — summa oylar × narx, POST yuboriladi', async () => {
    const user = userEvent.setup();
    const { calls } = mockApi(
      vendorRoutes({
        'POST /vendor/subscription/extend': () =>
          json(sub({ paidUntil: '2027-04-30T18:59:59.000Z', daysLeft: 108 })),
      }),
    );
    start();
    expect(await screen.findByText('31.01.2027 gacha')).toBeTruthy();
    expect(screen.getByText('BARFF (MOCK)')).toBeTruthy();
    expect(screen.getByText('Uzaytirildi')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Uzaytirish' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '3 oy' }));
    expect(within(dialog).getByText('Yangi muddat: 30.04.2027 gacha')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => {
      expect(calls.some((c) => c.path === '/vendor/subscription/extend')).toBe(true);
    });
    const body = calls.find((c) => c.path === '/vendor/subscription/extend')?.body;
    expect(body).toMatchObject({ months: 3, amount: 4_500_000, method: 'TRANSFER' });
  });

  it('Statistika: sonlar va tizim salomatligi', async () => {
    mockApi(vendorRoutes());
    start('/usage');
    expect(await screen.findByText('42')).toBeTruthy();
    expect(screen.getByText('11.2026')).toBeTruthy();
    expect(await screen.findByText('0004_b07_subscription')).toBeTruthy();
  });

  it('Boshqaruv: bloklash sababsiz yuborilmaydi', async () => {
    const user = userEvent.setup();
    let current = sub();
    const { calls } = mockApi(
      vendorRoutes({
        'GET /vendor/subscription': () => json(current),
        'POST /vendor/subscription/lock': () => {
          current = sub({ manualLock: true, lockReason: "To'lov yo'q", state: 'SUSPENDED' });
          return json(current);
        },
      }),
    );
    start('/control');
    await user.click(await screen.findByRole('button', { name: 'Tizimni bloklash' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Tizimni bloklash' }));
    expect(await within(dialog).findByText(/Sababni yozing/)).toBeTruthy();
    expect(calls.some((c) => c.path === '/vendor/subscription/lock')).toBe(false);

    await user.type(within(dialog).getByLabelText(/Sabab/), "To'lov yo'q");
    await user.click(within(dialog).getByRole('button', { name: 'Tizimni bloklash' }));
    expect(await screen.findByRole('button', { name: 'Blokdan chiqarish' })).toBeTruthy();
    expect(calls.find((c) => c.path === '/vendor/subscription/lock')?.body).toEqual({
      reason: "To'lov yo'q",
    });
  });

  it('B64: Boshqaruv → admin «Obuna» tugmasini yashirish (PUT /vendor/subscription/nav)', async () => {
    const user = userEvent.setup();
    let current = sub();
    const { calls } = mockApi(
      vendorRoutes({
        'GET /vendor/subscription': () => json(current),
        'PUT /vendor/subscription/nav': () => {
          current = sub({ subscriptionNavHidden: true });
          return json(current);
        },
      }),
    );
    start('/control');
    const sw = await screen.findByRole('switch', { name: "Admin ilovasida ko'rsatish" });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    await user.click(sw);
    await waitFor(() => {
      expect(sw.getAttribute('aria-checked')).toBe('false');
    });
    expect(calls.find((c) => c.path === '/vendor/subscription/nav')?.body).toEqual({
      hidden: true,
    });
  });

  it('B50: Boshqaruv → "Ilova haqida" matni o‘zgartiriladi (PUT /vendor/about)', async () => {
    const user = userEvent.setup();
    const { calls } = mockApi(
      vendorRoutes({
        'PUT /vendor/about': () =>
          json({
            title: 'MOCK sarlavha',
            text: null,
            telegram: 'MOCK_yordam',
            updatedAt: '2026-12-14T10:00:00.000Z',
          }),
      }),
    );
    start('/control');
    const heading = await screen.findByRole('heading', { name: 'Ilova haqida matni' });
    const form = within(heading.closest('form') ?? document.body);
    const title = form.getByLabelText('Sarlavha');
    await user.type(title, 'MOCK sarlavha');
    const tg = form.getByLabelText(/Telegram/);
    await user.type(tg, 'a b');
    expect(await screen.findByText(/Telegram nomi: 5–32/)).toBeTruthy();
    expect(form.getByRole<HTMLButtonElement>('button', { name: 'Saqlash' }).disabled).toBe(true);
    await user.clear(tg);
    await user.type(tg, '@MOCK_yordam');
    expect(screen.getAllByText('MOCK sarlavha').length).toBeGreaterThan(0);
    await user.click(form.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => {
      expect(calls.find((c) => c.path === '/vendor/about')?.body).toEqual({
        title: 'MOCK sarlavha',
        text: null,
        telegram: '@MOCK_yordam',
      });
    });
  });

  it('B95: Boshqaruv → davlat cheklovi: sizning davlat, IP tekshiruvi yoqiladi (PUT /vendor/region)', async () => {
    const user = userEvent.setup();
    let current = region();
    const { calls } = mockApi(
      vendorRoutes({
        'GET /vendor/region': () => json(current),
        'PUT /vendor/region': (init) => {
          current = {
            ...region(),
            settings: JSON.parse(init?.body as string) as VendorRegion['settings'],
          };
          return json(current);
        },
      }),
    );
    start('/control');
    expect(await screen.findByText('Davlat va domen cheklovi')).toBeTruthy();
    expect(screen.getByText('213.230.64.10')).toBeTruthy();
    // Bloklangan urinish ro'yxatda.
    expect(screen.getByText(/5\.8\.1\.1/)).toBeTruthy();
    const sw = screen.getByRole('switch', { name: 'IP bo‘yicha davlat tekshiruvi' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    await user.click(sw);
    await waitFor(() => {
      expect(sw.getAttribute('aria-checked')).toBe('true');
    });
    expect(calls.find((c) => c.method === 'PUT' && c.path === '/vendor/region')?.body).toEqual({
      ipCheck: true,
      countries: { UZ: true, TJ: false, RU: false, OTHER: false },
      domainLock: true,
      mapUzOnly: true,
    });
  });

  it('B97: tozalash menyusi o‘chiriladi; USB kalit fayli yaratiladi', async () => {
    const user = userEvent.setup();
    let current = { mockPurge: true, fullReset: true, keyCreatedAt: null as string | null };
    const created: string[] = [];
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }),
    );
    const { calls } = mockApi(
      vendorRoutes({
        'GET /vendor/setup-controls': () => json(current),
        'PUT /vendor/setup-controls': (init) => {
          current = { ...current, ...(JSON.parse(init?.body as string) as object) };
          return json(current);
        },
        'POST /vendor/setup-controls/key': () => {
          created.push('x');
          return json(
            {
              fileName: 'BARFF-NOLDAN-KALIT.key',
              content: 'BARFF-NOLDAN-KALIT v1\nkey: abc\n',
              createdAt: '2026-12-19T10:00:00.000Z',
            },
            201,
          );
        },
      }),
    );
    start('/control');
    expect(await screen.findByText('Tozalash menyulari')).toBeTruthy();
    expect(screen.getByText(/Kalit hali yaratilmagan/)).toBeTruthy();
    const sw = screen.getByRole('switch', { name: 'Hammasini noldan boshlash' });
    await user.click(sw);
    await waitFor(() => {
      expect(sw.getAttribute('aria-checked')).toBe('false');
    });
    expect(
      calls.find((c) => c.method === 'PUT' && c.path === '/vendor/setup-controls')?.body,
    ).toEqual({
      mockPurge: true,
      fullReset: false,
    });
    await user.click(screen.getByRole('button', { name: 'Kalit faylini yaratish' }));
    expect(await screen.findByText(/Kalit yaratilgan: 19\.12\.2026/)).toBeTruthy();
    expect(created).toHaveLength(1);
  });
});
