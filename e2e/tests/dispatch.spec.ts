/**
 * Admin dispetcher (B13, docs/06 `/admin/dispatch`): tayyor buyurtmalar · xarita · kuryerlar.
 * Kompyuterda sudrab tashlash (drag & drop), planshet va telefonda belgilab biriktirish.
 * Barcha ma'lumot — MOCK.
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

const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date());

const C1 = '01E2ECOURIER00000000000001';
const C2 = '01E2ECOURIER00000000000002';

function order(i: number) {
  return {
    id: `01E2EORDER${String(i).padStart(16, '0')}`,
    number: `BRF-261209-${String(i).padStart(4, '0')}`,
    status: 'READY',
    shopName: `MOCK Mehrob market ${String(i)}`,
    addressText: "MOCK Denov, Amir Temur ko'chasi, 11-uy",
    lat: 38.26 + i / 100,
    lng: 67.89 + i / 100,
    deliveryDate: today(),
    deliverySlot: '09:00-13:00',
    paymentMethod: i === 2 ? 'CREDIT' : 'CASH',
    total: 1_250_000 * i,
    totalPacks: 4 * i,
    late: i === 1,
    courierId: null as string | null,
    tripId: null as string | null,
    version: 1,
  };
}
type Order = ReturnType<typeof order>;

const couriers = [
  {
    id: C1,
    name: 'MOCK Sardor',
    phone: '+998901112233',
    vehicle: 'Damas 01A123BC',
    status: 'FREE',
    activeOrders: 0,
    activePacks: 0,
    deliveredToday: 3,
  },
  {
    id: C2,
    name: 'MOCK Jasur',
    phone: '+998901112244',
    vehicle: null,
    status: 'BUSY',
    activeOrders: 2,
    activePacks: 14,
    deliveredToday: 5,
  },
];

async function mockDispatch(page: Page) {
  const orders: Order[] = [1, 2, 3].map(order);
  const assigns: Record<string, unknown>[] = [];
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
    if (key === 'GET /admin/dispatch') {
      const trips = couriers.flatMap((c) => {
        const list = orders.filter((o) => o.courierId === c.id);
        return list.length === 0
          ? []
          : [
              {
                id: `01E2ETRIP${c.id.slice(-17)}`,
                courierId: c.id,
                date: today(),
                status: 'PLANNED',
                startedAt: null,
                orders: list,
                totalPacks: list.reduce((n, o) => n + o.totalPacks, 0),
                cashToCollect: list
                  .filter((o) => o.paymentMethod === 'CASH')
                  .reduce((n, o) => n + o.total, 0),
              },
            ];
      });
      return send(route, 200, {
        queue: orders.filter((o) => o.status === 'READY'),
        couriers,
        trips,
        serverTime: new Date().toISOString(),
      });
    }
    if (key === 'POST /admin/dispatch/assign') {
      const body = req.postDataJSON() as {
        courierId: string;
        orders: { id: string; version: number }[];
      };
      assigns.push(body);
      for (const item of body.orders) {
        const o = orders.find((x) => x.id === item.id);
        if (!o) continue;
        o.status = 'ASSIGNED';
        o.courierId = body.courierId;
        o.version += 1;
      }
      return send(route, 200, {
        tripId: `01E2ETRIP${body.courierId.slice(-17)}`,
        assigned: body.orders.map((o) => o.id),
        failed: [],
      });
    }
    return send(route, 404, { error: { code: 'NOT_FOUND', message: 'e2e' } });
  });
  return { orders, assigns };
}

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('Dispetcher — kompyuter 1280px', () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test('3 panel; buyurtmani kuryerga sudrab tashlash → reysda', async ({ page }) => {
    const api = await mockDispatch(page);
    await page.goto('/admin/dispatch');
    await expect(page.getByRole('heading', { name: /Tayyor buyurtmalar/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Kuryerlar/ })).toBeVisible();
    await expect(page.locator('[data-order]')).toHaveCount(3);
    await expect(page.locator('[data-order][data-late]')).toHaveCount(1);
    expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
    // B60: yuklanish ekrani yo'qolguncha sichqoncha unga tegadi.
    await expect(page.locator('#barff-splash')).toBeHidden();

    const handle = page.getByRole('button', { name: 'BRF-261209-0003 — kuryerga sudrash' });
    const target = page.locator('[data-courier="MOCK Sardor"]');
    const from = await handle.boundingBox();
    const to = await target.boundingBox();
    if (!from || !to) throw new Error('joylashuv topilmadi');
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 40, from.y + 20, { steps: 5 });
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
    await page.mouse.up();

    await expect(page.getByText('1 ta buyurtma MOCK Sardor ga berildi')).toBeVisible();
    expect(api.assigns[0]).toEqual({
      courierId: C1,
      orders: [{ id: '01E2EORDER0000000000000003', version: 1 }],
    });
    await expect(target.locator('[data-trip-order="BRF-261209-0003"]')).toBeVisible();
    await expect(page.locator('[data-order]')).toHaveCount(2);
  });
});

for (const width of [1024, 768]) {
  test.describe(`Dispetcher — planshet ${String(width)}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('belgilab "Shu kuryerga" — bitta reys', async ({ page }) => {
      const api = await mockDispatch(page);
      await page.goto('/admin/dispatch');
      await page.getByRole('checkbox', { name: 'BRF-261209-0001 — belgilash' }).click();
      await page.getByRole('checkbox', { name: 'BRF-261209-0002 — belgilash' }).click();
      await expect(page.getByText('2 ta belgilandi')).toBeVisible();
      expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
      await page
        .locator('[data-courier="MOCK Jasur"]')
        .getByRole('button', { name: 'Shu kuryerga (2)' })
        .click();
      await expect(page.getByText('2 ta buyurtma MOCK Jasur ga berildi')).toBeVisible();
      expect(api.assigns[0]).toMatchObject({ courierId: C2 });
      await expect(page.locator('[data-courier="MOCK Jasur"] [data-trip-order]')).toHaveCount(2);
      // Xarita bo'limi ochiladi (kalitsiz — tushunarli xabar)
      await page.getByRole('radio', { name: 'Xarita' }).click();
      await expect(page.getByText(/Xarita kaliti sozlanmagan/)).toBeVisible();
      expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
    });
  });
}

test.describe('Dispetcher — telefon 360px', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('belgilash → pastki panel → kuryer tanlash', async ({ page }) => {
    const api = await mockDispatch(page);
    await page.goto('/admin/dispatch');
    await page.getByRole('checkbox', { name: 'BRF-261209-0001 — belgilash' }).click();
    const bar = page.getByRole('region', { name: 'Belgilangan buyurtmalar' });
    await expect(bar).toBeInViewport();
    expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
    await bar.getByRole('button', { name: 'Kuryerga berish' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('2 ta buyurtma, 14 blok')).toBeVisible();
    await sheet.getByRole('button', { name: /MOCK Sardor/ }).click();
    await expect(page.getByText('1 ta buyurtma MOCK Sardor ga berildi')).toBeVisible();
    expect(api.assigns[0]).toEqual({
      courierId: C1,
      orders: [{ id: '01E2EORDER0000000000000001', version: 1 }],
    });
    await page.getByRole('radio', { name: 'Kuryerlar' }).click();
    await expect(page.locator('[data-trip-order="BRF-261209-0001"]')).toBeVisible();
    expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
  });
});
