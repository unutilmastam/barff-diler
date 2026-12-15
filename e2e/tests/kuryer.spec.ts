/**
 * Kuryer ilovasi (B14, docs/06 §4): topshiriqlar → surib qabul → yo'lda → topshirish (naqd).
 * Telefon (360px va 390px) — gorizontal siljish yo'q, harakat tugmasi ko'rinadi. Barcha ma'lumot — MOCK.
 */
import { expect, test, type Page, type Route } from '@playwright/test';

const COURIER = {
  id: '01E2ECOURIER00000000000000',
  phone: '+998900000005',
  login: null,
  fullName: 'MOCK Kuryer Sardor',
  role: 'COURIER',
  locale: 'uz',
  mustChangePassword: false,
};

const ID = '01E2EORDER0000000000000001';

function task(status: string, version: number) {
  return {
    id: ID,
    number: 'BRF-261209-0001',
    status,
    shopName: 'MOCK Baraka market',
    ownerFullName: 'MOCK Aziz Karimov',
    ownerPhone: '+998901234567',
    addressText: 'MOCK Toshkent, Chilonzor 9-kvartal, 12-uy',
    landmark: 'MOCK maktab yonida',
    lat: 41.29,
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
    agentName: 'MOCK Agent Bobur',
    agentPhone: '+998907654321',
    comment: null,
    version,
  };
}

function detail(status: string, version: number, allowed: string[]) {
  return {
    ...task(status, version),
    items: [
      {
        productId: '01E2EPROD00000000000000001',
        name: 'MOCK Anor sharbati',
        volumeMl: 1000,
        imageUrl: '/api/v1/files/mock-granat.webp',
        qtyPacks: 5,
        qtyLoose: 0,
        packSize: 12,
        unitPrice: 150_000,
      },
      {
        productId: '01E2EPROD00000000000000002',
        name: 'MOCK Olma sharbati',
        volumeMl: 1000,
        imageUrl: '/api/v1/files/mock-olma.webp',
        qtyPacks: 3,
        qtyLoose: 0,
        packSize: 12,
        unitPrice: 166_667,
      },
    ],
    allowedTransitions: allowed,
    deliveredAt: null,
    cashCollected: null,
    failReason: null,
  };
}

async function mockCourier(page: Page) {
  let status = 'ASSIGNED';
  let version = 4;
  const transitions: Record<string, unknown>[] = [];
  const send = (route: Route, code: number, body: unknown) =>
    route.fulfill({ status: code, contentType: 'application/json', body: JSON.stringify(body) });
  const allowed = () =>
    status === 'ASSIGNED'
      ? ['ACCEPTED']
      : status === 'ACCEPTED'
        ? ['ON_THE_WAY']
        : status === 'ON_THE_WAY'
          ? ['DELIVERED', 'FAILED']
          : [];

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/api\/v1/, '');
    const key = `${req.method()} ${path}`;
    if (key === 'POST /auth/refresh') {
      return send(route, 200, { accessToken: 'e2e.access.token', expiresIn: 900, user: COURIER });
    }
    if (key === 'GET /auth/me') return send(route, 200, COURIER);
    if (key === 'GET /courier/orders') {
      return send(route, 200, {
        items: status === 'DELIVERED' ? [] : [task(status, version)],
        courierStatus: status === 'ASSIGNED' ? 'FREE' : 'BUSY',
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
      });
    }
    if (key === `GET /courier/orders/${ID}`) {
      return send(route, 200, detail(status, version, allowed()));
    }
    if (key === `POST /orders/${ID}/transition`) {
      const body = req.postDataJSON() as { to: string };
      transitions.push(body);
      status = body.to;
      version += 1;
      return send(route, 200, {});
    }
    if (key === 'POST /courier/location') return send(route, 200, { saved: true });
    if (key === 'GET /courier/cash') {
      return send(route, 200, {
        date: '2026-12-09',
        total: 11_144_000,
        onHand: 11_144_000,
        handedOver: false,
        orders: [
          {
            id: ID,
            number: 'BRF-261209-0001',
            shopName: 'MOCK Baraka market',
            amount: 11_144_000,
            expected: 11_144_000,
            deliveredAt: '2026-12-09T05:00:00.000Z',
            handedOver: false,
          },
        ],
      });
    }
    return send(route, 404, { error: { code: 'NOT_FOUND', message: 'e2e' } });
  });
  return { transitions };
}

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [360, 390]) {
  test.describe(`Kuryer — ${String(width)}px`, () => {
    test.use({ viewport: { width, height: 780 }, hasTouch: true });

    test('Kassa: katta summa kartadan chiqib ketmaydi', async ({ page }) => {
      await mockCourier(page);
      await page.goto('/kuryer/cash');
      const cards = page.locator('p:has(> span.tabular-nums)');
      await expect(cards).toHaveCount(2);
      for (const p of await cards.all()) {
        await expect(p).toContainText('11 144 000');
        const fits = await p.evaluate((el) => {
          const card = el.parentElement?.getBoundingClientRect();
          const r = el.getBoundingClientRect();
          return card !== undefined && r.right <= card.right && el.scrollWidth <= el.clientWidth;
        });
        expect(fits).toBe(true);
      }
      expect(await noHorizontalScroll(page)).toBe(0);
    });

    test('qabul → yo‘lga chiqdim → topshirdim (naqd)', async ({ page }) => {
      const api = await mockCourier(page);
      await page.goto('/kuryer/');
      // B31: bosh sahifa — ko'rsatkichlar, maqsad, yangi buyurtma kartasi; ro'yxat — Buyurtmalar.
      await expect(page.getByTestId('courier-stats')).toBeVisible();
      await expect(page.getByTestId('goal-card')).toBeVisible();
      await expect(page.getByTestId('order-card')).toContainText('MOCK Baraka market');
      await expect(page.getByRole('switch', { name: 'Holatim' })).toBeVisible();
      await expect.poll(() => noHorizontalScroll(page)).toBeLessThanOrEqual(0);
      await page.getByRole('link', { name: 'Buyurtmalar' }).click();
      const list = page.locator('#tasks');
      await expect(list.getByText('MOCK Baraka market')).toBeVisible();
      await expect(page.getByText('Olinadigan naqd')).toBeVisible();
      await expect.poll(() => noHorizontalScroll(page)).toBeLessThanOrEqual(0);

      await list.getByText('MOCK Baraka market').click();
      const swipe = page.getByRole('button', { name: /Surib qabul qiling/ });
      await expect(swipe).toBeInViewport();
      await expect.poll(() => noHorizontalScroll(page)).toBeLessThanOrEqual(0);
      await swipe.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('button', { name: "Yo'lni ko'rsatish" })).toBeVisible();

      await page.getByRole('button', { name: "Yo'lga chiqdim" }).click();
      const deliver = page.getByRole('link', { name: /Topshirish/ });
      await expect(deliver).toBeInViewport();
      await deliver.click();

      await expect(page.getByLabel('Olingan naqd')).toHaveValue('1 250 000');
      await expect.poll(() => noHorizontalScroll(page)).toBeLessThanOrEqual(0);
      const confirm = page.getByRole('button', { name: /Surib topshiring/ });
      await confirm.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { name: 'Topshirildi!' })).toBeVisible();

      expect(api.transitions.map((b) => b.to)).toEqual(['ACCEPTED', 'ON_THE_WAY', 'DELIVERED']);
      expect(api.transitions[2]).toMatchObject({ cashCollected: 1_250_000 });
    });
  });
}

// B55: telefon yonga burilsa ham ilova tik qoladi.
test.describe('Kuryer — telefon yotiq (844×390)', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('ilova burilmaydi: tik ko‘rinish, pastki menyu ekranda', async ({ page }) => {
    await mockCourier(page);
    await page.goto('/kuryer/');
    await expect(page.getByTestId('goal-card')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-force-portrait', 'left');
    const body = await page.evaluate(() => {
      const r = document.body.getBoundingClientRect();
      return {
        w: document.body.clientWidth,
        h: document.body.clientHeight,
        rw: r.width,
        rh: r.height,
      };
    });
    // Ichki o'lcham — tik (eni < bo'yi), ekrandagi joy — butun yotiq ekran.
    expect(body.w).toBe(390);
    expect(body.h).toBe(844);
    expect(Math.round(body.rw)).toBe(844);
    expect(Math.round(body.rh)).toBe(390);
    await expect(page.getByRole('link', { name: 'Buyurtmalar' })).toBeInViewport();
    await page.screenshot({ path: 'test-results/b55-landscape.png' });
  });
});
