/**
 * Admin buyurtmalar (B11, docs/06 /admin/orders): Kanban ⇄ Jadval, telefonda tablar, tafsilot,
 * tasdiqlash (If-Match), qoldiq yetmasa ogohlantirish. Barcha ma'lumot — MOCK.
 */
import { expect, test, type Page, type Route } from '@playwright/test';

const ADMIN = {
  id: '01E2EADMIN0000000000000000',
  phone: '+998900000001',
  fullName: 'MOCK Admin',
  role: 'ADMIN',
  locale: 'uz',
  mustChangePassword: false,
};

const AT = '2026-12-09T04:31:00.000Z';
const STATUSES = ['NEW', 'NEW', 'CONFIRMED', 'PICKING', 'READY', 'ON_THE_WAY'] as const;

function order(i: number, status: string) {
  const id = `01E2EORDER${String(i).padStart(16, '0')}`;
  return {
    id,
    number: `BRF-261209-${String(i).padStart(4, '0')}`,
    status,
    shopId: '01SHOPMEHROB00000000000000',
    shopName: `MOCK Mehrob market ${String(i)}`,
    total: 1_250_000,
    totalPacks: 5,
    paymentMethod: 'CASH',
    deliveryDate: '2026-12-10',
    deliverySlot: '09:00-13:00',
    createdAt: AT,
    updatedAt: AT,
    clientId: null,
    agent: { id: '01E2EAGENT0000000000000000', name: 'MOCK Bobur' },
    courier: null,
    paymentStatus: 'UNPAID',
    farFromShop: i === 1,
    lastEvent: { to: status, actorName: 'MOCK Bobur', actorRole: 'AGENT', at: AT },
    version: 1,
  };
}

function detail(o: ReturnType<typeof order>) {
  return {
    order: {
      ...o,
      shop: {
        id: o.shopId,
        name: o.shopName,
        ownerFullName: 'MOCK Alisher Karimov',
        ownerPhone: '+998901112233',
        addressText: "MOCK Denov, Amir Temur ko'chasi, 11-uy",
        lat: null,
        lng: null,
      },
      items: [
        {
          productId: '01PRODUCT00000000000000001',
          name: { uz: 'MOCK Olma sharbati', ru: 'MOCK Яблочный сок' },
          slug: 'olma',
          volumeMl: 1000,
          imageUrl: '/x.webp',
          qtyPacks: 5,
          qtyLoose: 0,
          packSize: 12,
          unitPrice: 250_000,
          lineTotal: 1_250_000,
          pickedQty: null,
          pickedLoose: null,
          pickNote: null,
        },
      ],
      events: [
        {
          from: null,
          to: 'NEW',
          actorName: 'MOCK Bobur',
          actorRole: 'AGENT',
          note: null,
          meta: null,
          at: AT,
        },
      ],
      subtotal: o.total,
      discount: 0,
      comment: null,
      rejectReason: null,
      agentName: 'MOCK Bobur',
      courier: null,
      offlineCreatedAt: null,
      receiptCode: null,
      allowedTransitions:
        o.status === 'NEW' ? ['CONFIRMED', 'REJECTED', 'CANCELLED'] : ['CANCELLED'],
      canEdit: true,
      priceChanges: [],
    },
    shop: {
      debt: 300_000,
      creditLimit: 5_000_000,
      creditAvailable: 4_700_000,
      ordersCount: 12,
      extraPhone: null,
      landmark: null,
      status: 'ACTIVE',
    },
    agent: { id: '01E2EAGENT0000000000000000', name: 'MOCK Bobur', phone: '+998901234567' },
    distanceM: o.farFromShop ? 850 : 20,
    farFromShop: o.farFromShop,
    adminNote: null,
    stock: [
      {
        productId: '01PRODUCT00000000000000001',
        onHand: 24,
        reserved: 0,
        available: 24,
        heldByOrder: 0,
      },
    ],
    editable: true,
    canForce: true,
    requireAdminConfirmation: false,
  };
}

async function mockAdmin(page: Page) {
  const orders = STATUSES.map((s, i) => order(i + 1, s));
  const transitions: { ifMatch: string | null; body: unknown }[] = [];
  const send = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/api\/v1/, '');
    const key = `${req.method()} ${path}`;
    if (key === 'POST /auth/refresh') {
      return send(route, 200, { accessToken: 'e2e.access.token', expiresIn: 900, user: ADMIN });
    }
    if (key === 'GET /auth/me') return send(route, 200, ADMIN);
    if (key === 'GET /admin/orders') {
      return send(route, 200, {
        items: orders,
        total: orders.length,
        page: 1,
        agents: [{ id: '01E2EAGENT0000000000000000', name: 'MOCK Bobur' }],
        couriers: [],
        serverTime: AT,
      });
    }
    const one = /^\/admin\/orders\/([^/]+)$/.exec(path);
    if (req.method() === 'GET' && one) {
      const o = orders.find((x) => x.id === one[1]);
      return o
        ? send(route, 200, detail(o))
        : send(route, 404, { error: { code: 'NOT_FOUND', message: 'x' } });
    }
    const tr = /^\/orders\/([^/]+)\/transition$/.exec(path);
    if (req.method() === 'POST' && tr) {
      const body = req.postDataJSON() as { to: string; allowShortage?: boolean };
      transitions.push({ ifMatch: req.headers()['if-match'] ?? null, body });
      const o = orders.find((x) => x.id === tr[1]);
      if (!o) return send(route, 404, { error: { code: 'NOT_FOUND', message: 'x' } });
      if (!body.allowShortage) {
        return send(route, 409, {
          error: {
            code: 'STOCK_NOT_ENOUGH',
            message: 'stock',
            details: {
              lines: [
                {
                  productId: '01PRODUCT00000000000000001',
                  name: 'MOCK Olma sharbati',
                  need: 60,
                  available: 24,
                  packSize: 12,
                },
              ],
            },
          },
        });
      }
      o.status = body.to;
      o.version += 1;
      return send(route, 200, detail(o).order);
    }
    return send(route, 404, { error: { code: 'NOT_FOUND', message: 'e2e' } });
  });
  return { orders, transitions };
}

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('Admin buyurtmalar — kompyuter', () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test('Kanban: 5 ustun, kartalar va "kim harakat qildi"', async ({ page }) => {
    await mockAdmin(page);
    await page.goto('/admin/orders');
    const columns = page.locator('[data-kanban-column]');
    await expect(columns).toHaveCount(5);
    await expect(page.locator('[data-order-card]:visible')).toHaveCount(6);
    await expect(page.getByText(/Agent oldi — Bobur/).first()).toBeVisible();
    await expect(page.getByText('Magazindan uzoqda').first()).toBeVisible();
    expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
  });

  test("Jadval ko'rinishi", async ({ page }) => {
    await mockAdmin(page);
    await page.goto('/admin/orders');
    await page.getByRole('radio', { name: 'Jadval' }).click();
    await expect(page.getByRole('table')).toBeVisible();
    await expect(page.getByText('BRF-261209-0001').first()).toBeVisible();
  });

  test('Tafsilot: qoldiq yetmaydi → "Baribir tasdiqlash", If-Match yuboriladi', async ({
    page,
  }) => {
    const api = await mockAdmin(page);
    await page.goto('/admin/orders');
    await page.locator('[data-order-card]:visible').first().click();
    await expect(page.getByText('Yetmaydi: 2 blok bor')).toBeVisible();
    await expect(page.getByText(/Magazindan .* uzoqda olingan/)).toBeVisible();
    await page.keyboard.press('a');
    await expect(page.getByText("Omborda yetarli qoldiq yo'q")).toBeVisible();
    await page.getByRole('button', { name: 'Baribir tasdiqlash' }).click();
    await expect(page.getByText('Buyurtma tasdiqlandi')).toBeVisible();
    expect(api.transitions).toHaveLength(2);
    expect(api.transitions[0]?.ifMatch).toBe('1');
    expect(api.transitions[1]?.body).toMatchObject({ to: 'CONFIRMED', allowShortage: true });
  });
});

test.describe('Admin buyurtmalar — telefon', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('Kanban o‘rniga tablar, gorizontal siljish yo‘q', async ({ page }) => {
    await mockAdmin(page);
    await page.goto('/admin/orders');
    await expect(page.getByRole('tablist', { name: 'Buyurtma holatlari' })).toBeVisible();
    await expect(page.locator('[data-order-card]:visible')).toHaveCount(2);
    await page.getByRole('tab', { name: /Tasdiqlandi/ }).click();
    await expect(page.locator('[data-order-card]:visible')).toHaveCount(1);
    expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
  });
});
