/**
 * Admin → Xodimlar: admin agent/omborchi/kuryerni qo'shadi va parol beradi.
 * Telefon (360px) va kompyuter (1280px) — gorizontal siljish yo'q. Barcha ma'lumot — MOCK.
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

function user(i: number, role: string, fullName: string) {
  return {
    id: `01E2ESTAFF${String(i).padStart(16, '0')}`,
    role,
    fullName,
    phone: `+99890111220${String(i)}`,
    login: null,
    avatarUrl: null,
    vehicle: role === 'COURIER' ? 'MOCK Damas 01A123BC' : null,
    courierStatus: role === 'COURIER' ? 'FREE' : null,
    isActive: true,
    mustChangePassword: false,
    lastSeenAt: null,
    createdAt: '2026-12-01T05:00:00.000Z',
  };
}

async function mockStaff(page: Page) {
  const items = [
    user(1, 'AGENT', 'MOCK Agent Jasur Toshmatov'),
    user(2, 'WAREHOUSE', 'MOCK Omborchi Dilshod'),
    user(3, 'COURIER', 'MOCK Kuryer Sardor'),
  ];
  const created: Record<string, unknown>[] = [];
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
    if (key === 'GET /admin/users') return send(route, 200, { items });
    if (key === 'POST /admin/users') {
      const body = req.postDataJSON() as { role: string; fullName: string };
      created.push(body);
      const u = user(4, body.role, body.fullName);
      items.push(u);
      return send(route, 201, u);
    }
    return send(route, 404, { error: { code: 'NOT_FOUND', message: 'e2e' } });
  });
  return { created };
}

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [360, 1280]) {
  test.describe(`Xodimlar — ${String(width)}px`, () => {
    test.use({ viewport: { width, height: 820 } });

    test("kuryer qo'shish → kirish ma'lumotlari", async ({ page }) => {
      const api = await mockStaff(page);
      await page.goto('/admin/users');
      await expect(page.getByText('MOCK Agent Jasur Toshmatov')).toBeVisible();
      expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);

      await page.getByRole('button', { name: "Xodim qo'shish" }).first().click();
      await page.getByRole('radio', { name: 'Kuryer' }).click();
      await page.getByRole('textbox', { name: 'F.I.Sh.' }).fill('MOCK Kuryer Yangi');
      await page.getByRole('textbox', { name: 'Telefon', exact: true }).fill('901112204');
      await page.getByLabel('Parol', { exact: true }).fill('Kuryer-parol-1');
      // B49: raqam maydoni — hudud kodi, so'ng raqam (avtomatik o'tadi).
      await page.getByLabel('Hudud kodi').fill('01');
      await page.getByLabel('Mashina').pressSequentially('a123ea');
      await expect(page.getByLabel('Mashina')).toHaveValue('A 123 EA');
      await page.getByRole('button', { name: "Qo'shish", exact: true }).click();

      const dialog = page.getByRole('dialog', { name: 'Kirish maʼlumotlari' });
      await expect(dialog.getByText('Kuryer-parol-1')).toBeVisible();
      await expect(dialog.getByText(/\/kuryer\/$/)).toBeVisible();
      expect(api.created[0]).toMatchObject({
        role: 'COURIER',
        fullName: 'MOCK Kuryer Yangi',
        vehicle: '01 A 123 EA',
        password: 'Kuryer-parol-1',
      });
      expect(await noHorizontalScroll(page)).toBeLessThanOrEqual(0);
    });
  });
}
