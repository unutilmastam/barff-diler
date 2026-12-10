/**
 * Ombor (B12, docs/06 Ombor): navbat → "Qabul qilib yig'ish" → yig'ish ekrani ("Tayyor" faqat
 * hamma qator belgilanganda) → kuryerga berish; qoldiq. Planshet (768/1024) va telefon (360).
 * Barcha ma'lumot — MOCK.
 */
import { expect, test, type Page, type Route } from '@playwright/test';

const WAREHOUSE = {
  id: '01E2EWAREHOUSE000000000000',
  phone: '+998900000005',
  fullName: 'MOCK Omborchi',
  role: 'WAREHOUSE',
  locale: 'uz',
  mustChangePassword: false,
};

const AT = '2026-12-09T04:31:00.000Z';
const P1 = '01PRODUCT00000000000000001';
const P2 = '01PRODUCT00000000000000002';
const STATUSES = ['NEW', 'PICKING', 'READY'] as const;

const ALLOWED: Record<string, string[]> = {
  NEW: ['CONFIRMED', 'PICKING'],
  CONFIRMED: ['PICKING'],
  PICKING: ['READY', 'PICK_ISSUE'],
  READY: ['ASSIGNED'],
  ASSIGNED: ['ASSIGNED', 'READY'],
};

function card(i: number, status: string) {
  return {
    id: `01E2EORDER${String(i).padStart(16, '0')}`,
    number: `BRF-261209-${String(i).padStart(4, '0')}`,
    status,
    shopName: `MOCK Mehrob market ${String(i)}`,
    addressText: "MOCK Denov, Amir Temur ko'chasi, 11-uy",
    deliveryDate: '2026-12-10',
    deliverySlot: '09:00-13:00',
    paymentMethod: 'CASH',
    totalPacks: 8,
    lines: 2,
    pickedLines: status === 'PICKING' ? 1 : 0,
    comment: i === 1 ? 'Darvoza orqa tomonda' : null,
    courier: null as { id: string; name: string } | null,
    late: i === 1,
    lastEvent: null,
    version: 1,
    allowedTransitions: ALLOWED[status] ?? [],
  };
}

function detail(c: ReturnType<typeof card>) {
  return {
    ...c,
    shopPhone: '+998901112233',
    landmark: null,
    agentName: 'MOCK Bobur',
    packedPhotoUrl: null,
    events: [],
    items: [
      {
        productId: P1,
        name: { uz: 'MOCK Anor sharbati', ru: 'MOCK Гранатовый сок' },
        imageUrl: '/x.webp',
        flavor: 'granat',
        volumeMl: 1000,
        packSize: 12,
        qtyPacks: 5,
        qtyLoose: 0,
        pickedQty: null,
        pickedLoose: null,
        pickNote: null,
        location: 'A-03',
        onHand: 40,
      },
      {
        productId: P2,
        name: { uz: 'MOCK Olma sharbati', ru: 'MOCK Яблочный сок' },
        imageUrl: '/x.webp',
        flavor: 'olma',
        volumeMl: 1000,
        packSize: 12,
        qtyPacks: 3,
        qtyLoose: 0,
        pickedQty: null,
        pickedLoose: null,
        pickNote: null,
        location: 'B-01',
        onHand: 2,
      },
    ],
  };
}

const stockRow = (productId: string, name: string, onHand: number, low: boolean) => ({
  productId,
  name: { uz: name, ru: name },
  imageUrl: '/x.webp',
  flavor: 'olma',
  volumeMl: 1000,
  packSize: 12,
  isActive: true,
  onHand,
  reserved: 3,
  available: onHand - 3,
  minLevel: 10,
  location: 'B-01',
  low,
});

async function mockOmbor(page: Page) {
  const orders = STATUSES.map((s, i) => card(i + 1, s));
  const transitions: { ifMatch: string | null; body: Record<string, unknown> }[] = [];
  const send = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/api\/v1/, '');
    const key = `${req.method()} ${path}`;
    if (key === 'POST /auth/refresh') {
      return send(route, 200, { accessToken: 'e2e.access.token', expiresIn: 900, user: WAREHOUSE });
    }
    if (key === 'GET /auth/me') return send(route, 200, WAREHOUSE);
    if (key === 'GET /warehouse/queue') {
      return send(route, 200, { items: orders, requireAdminConfirmation: false, serverTime: AT });
    }
    if (key === 'GET /warehouse/pick-list') {
      return send(route, 200, {
        date: '2026-12-09',
        totalPacks: 16,
        orders: 2,
        lines: [
          {
            productId: P1,
            name: { uz: 'MOCK Anor sharbati', ru: 'MOCK Гранатовый сок' },
            imageUrl: '/x.webp',
            flavor: 'granat',
            volumeMl: 1000,
            location: 'A-03',
            packs: 10,
            orders: 2,
            onHand: 40,
            available: 30,
          },
        ],
      });
    }
    if (key === 'GET /warehouse/couriers') {
      return send(route, 200, {
        items: [
          {
            id: '01E2ECOURIER00000000000001',
            name: 'MOCK Sardor',
            phone: '+998901112233',
            vehicle: 'Damas 01A123BC',
            status: 'FREE',
            activeOrders: 0,
            activePacks: 0,
            deliveredToday: 3,
          },
          {
            id: '01E2ECOURIER00000000000002',
            name: 'MOCK Jasur',
            phone: '+998901112244',
            vehicle: null,
            status: 'BUSY',
            activeOrders: 2,
            activePacks: 14,
            deliveredToday: 5,
          },
        ],
      });
    }
    if (key === 'GET /stock') {
      return send(route, 200, {
        items: [
          stockRow(P1, 'MOCK Anor sharbati', 40, false),
          stockRow(P2, 'MOCK Olma sharbati', 2, true),
        ],
      });
    }
    const one = /^\/warehouse\/orders\/([^/]+)$/.exec(path);
    if (req.method() === 'GET' && one) {
      const o = orders.find((x) => x.id === one[1]);
      return o
        ? send(route, 200, detail(o))
        : send(route, 404, { error: { code: 'NOT_FOUND', message: 'x' } });
    }
    const tr = /^\/orders\/([^/]+)\/transition$/.exec(path);
    if (req.method() === 'POST' && tr) {
      const body = req.postDataJSON() as Record<string, unknown>;
      transitions.push({ ifMatch: req.headers()['if-match'] ?? null, body });
      const o = orders.find((x) => x.id === tr[1]);
      if (!o) return send(route, 404, { error: { code: 'NOT_FOUND', message: 'x' } });
      o.status = String(body.to);
      o.version += 1;
      o.allowedTransitions = ALLOWED[o.status] ?? [];
      if (body.to === 'ASSIGNED') o.courier = { id: String(body.courierId), name: 'MOCK Sardor' };
      return send(route, 200, {});
    }
    return send(route, 404, { error: { code: 'NOT_FOUND', message: 'e2e' } });
  });
  return { orders, transitions };
}

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [1024, 768]) {
  test.describe(`Ombor — planshet ${String(width)}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("navbat → qabul qilib yig'ish → belgilash → Tayyor", async ({ page }) => {
      const api = await mockOmbor(page);
      await page.goto('/ombor/');
      await expect(page.locator('[data-order-card]:visible')).toHaveCount(2);
      await expect(page.getByText(/Kechikmoqda/)).toBeVisible();
      expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);

      // Kunlik jami
      await page.getByRole('button', { name: /Kunlik jami/ }).click();
      await expect(page.getByText('16 blok · 2 ta buyurtma')).toBeVisible();

      await page.getByRole('button', { name: "Qabul qilib yig'ish" }).click();
      await expect(page.getByRole('heading', { name: "Yig'ish · BRF-261209-0001" })).toBeVisible();
      expect(api.transitions[0]?.body).toEqual({ to: 'PICKING' });
      expect(api.transitions[0]?.ifMatch).toBe('1');

      const ready = page.getByRole('button', { name: 'Tayyor', exact: true });
      await expect(ready).toBeDisabled();
      await page.getByRole('button', { name: 'MOCK Anor sharbati — olindi' }).click();
      await page.getByRole('button', { name: 'MOCK Olma sharbati — olindi' }).click();
      await expect(page.getByText('2 / 2')).toBeVisible();
      expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
      await expect(ready).toBeEnabled();
      await ready.click();
      await expect(page.getByText('BRF-261209-0001 tayyor')).toBeVisible();
      expect(api.transitions[1]?.body).toMatchObject({ to: 'READY' });
    });
  });
}

test.describe('Ombor — telefon 360px', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('kuryerga berish: bo‘sh kuryerlar yuklamasi bilan', async ({ page }) => {
    const api = await mockOmbor(page);
    await page.goto('/ombor/');
    await expect(page.locator('[data-order-card]:visible').first()).toBeVisible();
    expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
    await page.getByRole('tab', { name: /Tayyor/ }).click();
    await page.getByRole('button', { name: 'Kuryerga berish' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('2 ta buyurtma, 14 blok')).toBeVisible();
    await sheet.getByRole('button', { name: /MOCK Sardor/ }).click();
    await sheet.getByRole('button', { name: 'Kuryerga berish' }).click();
    await expect(page.getByText('Buyurtma kuryerga berildi')).toBeVisible();
    expect(api.transitions[0]?.body).toEqual({
      to: 'ASSIGNED',
      courierId: '01E2ECOURIER00000000000001',
    });
  });

  test('yig\'ish ekrani: qatorlar sig\'adi, "Tayyor" pastda', async ({ page }) => {
    await mockOmbor(page);
    await page.goto('/ombor/pick/01E2EORDER0000000000000002');
    await expect(page.getByRole('button', { name: 'MOCK Olma sharbati — olindi' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tayyor', exact: true })).toBeInViewport();
    expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
  });

  test('qoldiq: kamlar belgilangan, gorizontal siljish yo‘q', async ({ page }) => {
    await mockOmbor(page);
    await page.goto('/ombor/stock');
    await expect(page.getByText('MOCK Olma sharbati')).toBeVisible();
    await expect(page.locator('[data-low]')).toHaveCount(1);
    expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
  });
});
