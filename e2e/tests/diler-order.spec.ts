/**
 * Diler sifat mezonlari (docs/13 §12): saqlangan magazinga 3 mahsulotli buyurtma ≤ 30 s,
 * internetsiz buyurtma navbatga tushib, aloqa tiklanganda bir marta ketadi, javob yo'qolsa ham
 * dublikat yo'q, 360/390/768/1024 + qorong'i mavzu + 3 til — gorizontal siljish yo'q.
 */
import { expect, test, type Page } from '@playwright/test';
import { mockDiler, PRODUCTS } from './diler-fake';

const BASE = '/diler/';

async function openApp(page: Page, path = '') {
  await page.goto(BASE + path);
  await expect(page.locator('main').first()).toBeAttached();
}

/** Bosh ekran → (+) Yangi buyurtma → Magazin tanlang → Mehrob → 3 mahsulot → Savat → Rasmiylashtirish. */
async function fillOrder(page: Page) {
  await openApp(page);
  await page.getByRole('link', { name: 'Yangi buyurtma' }).first().click();
  await page.getByRole('button', { name: /Magazin tanlang/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Mehrob market/ })
    .first()
    .click();
  for (const p of PRODUCTS.slice(0, 3)) {
    await page.getByRole('button', { name: `${p.name.uz} — savatga qo'shish` }).click();
  }
  await page.getByRole('link', { name: /Savatga o'tish/ }).click();
  await page
    .getByRole('link', { name: 'Rasmiylashtirish' })
    .or(page.getByRole('button', { name: 'Rasmiylashtirish' }))
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'Rasmiylashtirish' })).toBeVisible();
  await expect(page.getByText('Mehrob market').first()).toBeVisible();
}

async function confirm(page: Page) {
  const swipe = page.getByRole('button', { name: /Omborga yuborish/ });
  await swipe.focus();
  await page.keyboard.press('Enter');
}

test.describe('Diler buyurtma', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('saqlangan magazin + 3 mahsulot ≤ 30 s', async ({ page }) => {
    const api = await mockDiler(page);
    const started = Date.now();
    await fillOrder(page);
    await confirm(page);
    await expect(page.getByRole('heading', { name: 'Buyurtma yuborildi' })).toBeVisible();
    const elapsed = Date.now() - started;
    expect(elapsed, `buyurtma ${String(elapsed)} ms`).toBeLessThan(30_000);
    expect(api.orders).toHaveLength(1);
    expect(api.posts[0]?.key).toBe(api.posts[0]?.clientId);
    await expect(page.getByText(String(api.orders[0]?.number))).toBeVisible();
  });

  test('B40: yarmi hozir naqd, qolgani qarzga', async ({ page }) => {
    const api = await mockDiler(page);
    await fillOrder(page);
    const now = page.getByRole('radiogroup', { name: 'Hozir olindi' });
    await now.getByRole('radio', { name: 'Naqd' }).click();
    await page.getByRole('button', { name: 'Yarmi' }).click();
    await page
      .getByRole('radiogroup', { name: 'Qolgani' })
      .getByRole('radio', { name: 'Qarzga' })
      .click();
    await confirm(page);
    await expect(page.getByRole('heading', { name: 'Buyurtma yuborildi' })).toBeVisible();
    const body = api.posts[0]?.body;
    expect(body?.paymentMethod).toBe('CREDIT');
    expect(body?.prepaid?.method).toBe('CASH');
    expect(body?.prepaid?.amount).toBeGreaterThan(0);
  });

  test('internetsiz: navbatga tushadi, aloqa tiklanganda bir marta ketadi', async ({ page }) => {
    const api = await mockDiler(page);
    await fillOrder(page);
    api.offline = true;
    await confirm(page);
    await expect(page.getByRole('heading', { name: 'Buyurtma saqlandi' })).toBeVisible();
    expect(api.orders).toHaveLength(0);
    api.offline = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(() => api.orders.length, { timeout: 15_000 }).toBe(1);
    // Yana bir bor flush bo'lsa ham dublikat yo'q
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(1500);
    expect(api.orders).toHaveLength(1);
    expect(new Set(api.posts.map((p) => p.clientId)).size).toBe(1);
  });

  test('javob yo‘qolsa — qayta yuboriladi, lekin buyurtma bitta', async ({ page }) => {
    const api = await mockDiler(page);
    await fillOrder(page);
    api.loseResponses = 1;
    await confirm(page);
    await expect(page.getByRole('heading', { name: 'Buyurtma saqlandi' })).toBeVisible();
    expect(api.orders).toHaveLength(1);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(() => api.posts.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
    expect(api.orders).toHaveLength(1);
    expect(new Set(api.posts.map((p) => p.key)).size).toBe(1);
    await expect(page.getByText(/yuborilishini kutmoqda/)).toBeHidden();
  });
});

const VIEWPORTS = [
  { width: 360, height: 780 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
];
const LOCALES = ['uz', 'ru', 'uz-Cyrl'] as const;

async function noHorizontalScroll(page: Page, label: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${label}: gorizontal siljish`).toBeLessThanOrEqual(0);
}

for (const vp of VIEWPORTS) {
  for (const locale of LOCALES) {
    test(`ekranlar ${String(vp.width)}px · ${locale} · qorong'i`, async ({ page }) => {
      await page.setViewportSize(vp);
      await page.addInitScript((loc) => {
        localStorage.setItem('barff-locale', loc);
        localStorage.setItem('barff-theme', 'dark');
      }, locale);
      await mockDiler(page);
      for (const path of ['', 'catalog', 'orders', 'shops', 'outbox', 'stats']) {
        await openApp(page, path);
        await page.waitForLoadState('networkidle');
        expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
        await noHorizontalScroll(page, `${path || 'home'}-${String(vp.width)}-${locale}`);
      }
      await test.info().attach(`home-${String(vp.width)}-${locale}`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    });
  }
}
