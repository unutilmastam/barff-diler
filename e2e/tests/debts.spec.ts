/**
 * B57: Qarzlar bo'limi (Ombor): ro'yxat → magazin → pul qabul qilish (yarmi, qolgani qarz).
 * Telefon (390) va planshet (1024). Barcha ma'lumot — MOCK.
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

const SHOP = '01E2ESHOP00000000000000001';

const LIST = {
  items: [
    {
      shopId: SHOP,
      shopName: 'MOCK Baraka market',
      ownerName: 'MOCK Anvar Karimov',
      phone: '+998901234567',
      agentName: 'MOCK Bobur',
      debt: 1_250_000,
      dueOn: '2026-12-10',
      daysLeft: -5,
      overdue: true,
      openCount: 2,
    },
    {
      shopId: '01E2ESHOP00000000000000002',
      shopName: 'MOCK Mehrob savdo',
      ownerName: 'MOCK Dilshod',
      phone: '+998907654321',
      agentName: 'MOCK Bobur',
      debt: 480_000,
      dueOn: '2026-12-17',
      daysLeft: 2,
      overdue: false,
      openCount: 1,
    },
    {
      shopId: '01E2ESHOP00000000000000003',
      shopName: 'MOCK Oila do‘koni',
      ownerName: 'MOCK Gulnora',
      phone: '+998935551122',
      agentName: null,
      debt: 215_000,
      dueOn: '2026-12-26',
      daysLeft: 11,
      overdue: false,
      openCount: 1,
    },
  ],
  totalDebt: 1_945_000,
  overdueDebt: 1_250_000,
  count: 3,
};

function detail(debt: number) {
  return {
    shopId: SHOP,
    shopName: 'MOCK Baraka market',
    ownerName: 'MOCK Anvar Karimov',
    phone: '+998901234567',
    address: 'MOCK Denov, Amir Temur ko‘chasi, 11-uy',
    agentName: 'MOCK Bobur',
    debt,
    advance: 0,
    creditLimit: 0,
    dueOn: '2026-12-10',
    overdue: true,
    open: [
      {
        orderId: 'o1',
        number: 'BRF-261126-0004',
        createdAt: '2026-11-26T05:00:00.000Z',
        deliveredAt: '2026-11-26T09:30:00.000Z',
        createdBy: { name: 'MOCK Bobur', role: 'AGENT' },
        courier: { name: 'MOCK Sardor', role: 'COURIER' },
        total: 900_000,
        paid: 150_000,
        due: 750_000,
        dueOn: '2026-12-10',
        daysLeft: -5,
        overdue: true,
        extended: false,
      },
      {
        orderId: 'o2',
        number: 'BRF-261205-0011',
        createdAt: '2026-12-05T05:00:00.000Z',
        deliveredAt: '2026-12-05T10:10:00.000Z',
        createdBy: { name: 'MOCK Bobur', role: 'AGENT' },
        courier: { name: 'MOCK Jasur', role: 'COURIER' },
        total: 500_000,
        paid: 0,
        due: 500_000,
        dueOn: '2026-12-22',
        daysLeft: 7,
        overdue: false,
        extended: true,
      },
    ],
    history: [
      {
        id: 'e1',
        kind: 'EXTEND',
        amount: null,
        orderNumber: 'BRF-261205-0011',
        method: null,
        note: 'Egasi safarda',
        by: { name: 'MOCK Admin', role: 'ADMIN' },
        at: '2026-12-14T06:20:00.000Z',
        dueFrom: '2026-12-19',
        dueTo: '2026-12-22',
      },
      {
        id: 'l3',
        kind: 'PAYMENT',
        amount: 150_000,
        orderNumber: 'BRF-261126-0004',
        method: 'CASH',
        note: null,
        by: { name: 'MOCK Omborchi', role: 'WAREHOUSE' },
        at: '2026-12-08T11:00:00.000Z',
        dueFrom: null,
        dueTo: null,
      },
      {
        id: 'l2',
        kind: 'DEBT',
        amount: 500_000,
        orderNumber: 'BRF-261205-0011',
        method: null,
        note: null,
        by: { name: 'MOCK Bobur', role: 'AGENT' },
        at: '2026-12-05T10:10:00.000Z',
        dueFrom: null,
        dueTo: null,
      },
    ],
    accounts: [],
  };
}

async function mockDebts(page: Page) {
  const pays: unknown[] = [];
  let debt = 1_250_000;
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
    if (key === 'GET /debts') return send(route, 200, LIST);
    if (key === `GET /debts/${SHOP}`) return send(route, 200, detail(debt));
    if (key === `POST /debts/${SHOP}/pay`) {
      const body = req.postDataJSON() as { amount: number };
      pays.push(body);
      debt -= body.amount;
      return send(route, 200, detail(debt));
    }
    return send(route, 404, { error: { code: 'NOT_FOUND', message: 'e2e' } });
  });
  return { pays };
}

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('Qarzlar — telefon 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('ro‘yxat → magazin → yarmini olish', async ({ page }) => {
    const api = await mockDebts(page);
    await page.goto('/ombor/debts');
    const list = page.getByRole('list', { name: "Qarzdorlar ro'yxati" });
    await expect(list.getByRole('link')).toHaveCount(3);
    // Pastki menyuda "Qarzlar".
    await expect(page.getByRole('link', { name: 'Qarzlar' }).last()).toBeVisible();
    expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
    if (process.env.B57_SHOT) {
      await page.screenshot({ path: '../docs/screens/b57-qarzlar-royxat.png' });
    }

    await list.getByRole('link', { name: /MOCK Baraka market/ }).click();
    await expect(page.getByRole('list', { name: "O'zgarishlar tarixi" })).toContainText(
      'MOCK Admin · Admin',
    );
    expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
    if (process.env.B57_SHOT) {
      await page.screenshot({ path: '../docs/screens/b57-qarzlar-magazin.png' });
    }

    await page.getByRole('button', { name: 'Pul qabul qilish' }).click();
    await page.getByRole('button', { name: 'Yarmi' }).click();
    await expect(page.getByText(/Qoladi: 625 000/)).toBeVisible();
    await page.getByRole('button', { name: 'Qabul qilish', exact: true }).click();
    await expect.poll(() => api.pays).toEqual([{ amount: 625_000, method: 'CASH' }]);
    await expect(page.getByText(/Qolgan qarz: 625 000/)).toBeVisible();
  });
});

test.describe('Qarzlar — planshet 1024px', () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test('yon menyuda Qarzlar, sahifa sig‘adi', async ({ page }) => {
    await mockDebts(page);
    await page.goto('/ombor/debts');
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Qarzlar' })).toBeVisible();
    await expect(page.getByText('MOCK Mehrob savdo')).toBeVisible();
    expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
  });
});
