/**
 * B28 (docs/16 R9): ilova ichidagi bildirishnoma tepadan tushadi, 3 s da o'zi yo'qoladi,
 * yon tomonga surib yopiladi; pastga surish yopmaydi. Kamaytirilgan harakatda animatsiya yo'q.
 */
import { expect, test, type Page } from '@playwright/test';
import { mockDiler, PRODUCTS } from './diler-fake';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const PRODUCT = PRODUCTS[0];

async function addToCart(page: Page) {
  if (!PRODUCT) throw new Error('mahsulot yo‘q');
  await page.goto(`/diler/product/${PRODUCT.id}`);
  await page.getByRole('button', { name: "Savatga qo'shish", exact: true }).click();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: "Savatga qo'shildi" });
  await expect(toast).toBeVisible();
  // Tushish animatsiyasi (Sonner ~0,4 s) tugasin.
  await page.waitForTimeout(600);
  return toast;
}

/** Barmoq bilan surish (haqiqiy touch hodisalari, CDP). */
async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  const at = (i: number) => [{ x: from.x + (dx * i) / 10, y: from.y + (dy * i) / 10 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('tepada chiqadi va 3 soniyada o‘zi yo‘qoladi', async ({ page }) => {
  await mockDiler(page);
  const toast = await addToCart(page);
  const box = await toast.boundingBox();
  expect(box, 'toast joyi').not.toBeNull();
  // Ekranning yuqori qismida (pastki menyu ustida emas).
  expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
  expect(box?.y ?? 999).toBeLessThan(844 / 3);
  await expect(toast).toBeHidden({ timeout: 5000 });
});

test('yon tomonga surib yopiladi, pastga surish yopmaydi', async ({ page }) => {
  await mockDiler(page);
  const toast = await addToCart(page);
  const box = await toast.boundingBox();
  if (!box) throw new Error('toast yo‘q');
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await drag(page, center, 0, 120);
  await expect(toast).toBeVisible();
  await drag(page, center, -220, 0);
  await expect(toast).toBeHidden({ timeout: 1500 });
});

test('kamaytirilgan harakat: animatsiya yo‘q', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockDiler(page);
  const toast = await addToCart(page);
  const transition = await toast.evaluate((el) => getComputedStyle(el).transitionDuration);
  // Tailwind/tokens: reduced-motion — 0,01 ms (amalda yo'q).
  expect(transition.split(',').every((d) => parseFloat(d) < 0.01)).toBe(true);
});
