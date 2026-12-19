/**
 * B91: agent bosh ekranidagi "Bonuslar" kartasi — blok va qiymati; bosilsa "Bonuslar" sahifasi
 * (jami, mahsulot bo'yicha, buyurtmalar, PDF/Excel).
 */
import { expect, test } from '@playwright/test';
import { mockDiler, PRODUCTS } from './diler-fake';

const product = PRODUCTS[0];

test('bonus kartasi qiymat bilan, bosilsa Bonuslar oynasi ochiladi', async ({ page }) => {
  if (!product) throw new Error('PRODUCTS bo‘sh');
  await mockDiler(page);
  await page.route('**/api/v1/agent/home*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        today: { orders: 2, amount: 2_400_000, newShops: 0, delivered: 1 },
        active: [],
        activeCount: 0,
        nearby: [],
        bonus: { today: 2, month: 10, monthOrders: 6, monthValue: 1_250_000, todayValue: 250_000 },
      }),
    }),
  );
  await page.route('**/api/v1/bonuses?*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        from: '2026-12-01',
        to: '2026-12-19',
        orders: [
          {
            orderId: 'o1',
            invoiceNo: 41,
            number: 'B-41',
            createdAt: '2026-12-18T07:30:00.000Z',
            shopName: 'Mehrob market',
            agentName: 'Agent',
            status: 'DELIVERED',
            packs: 3,
            value: 375_000,
            lines: [
              {
                productId: product.id,
                name: 'Olma',
                volumeMl: 1000,
                measureUnit: 'ml',
                packs: 3,
                unitPrice: 125_000,
                value: 375_000,
              },
            ],
          },
        ],
        products: [
          {
            productId: product.id,
            name: 'Olma',
            volumeMl: 1000,
            measureUnit: 'ml',
            packs: 3,
            orders: 1,
            value: 375_000,
          },
        ],
        totals: { orders: 1, shops: 1, packs: 3, value: 375_000 },
      }),
    }),
  );
  await page.goto('/diler/');
  await expect(page.getByTestId('home-bonus')).toHaveText('10 blok');
  await expect(page.getByTestId('home-bonus-value')).toContainText('1 250 000');
  await page.getByTestId('slide-open-bonus').click();
  await expect(page.getByTestId('bonus-sheet')).toBeVisible();
  await expect(page.getByTestId('bonus-page-packs')).toHaveText('3 blok');
  await expect(page.getByTestId('bonus-page-value')).toContainText('375 000');
  await expect(page.getByRole('button', { name: /Bonus nakladnoy № 41/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'PDF hisobot' })).toBeVisible();
  if (process.env.SHOT) {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'test-results/bonus-page.png' });
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/diler/');
    await expect(page.getByTestId('home-bonus')).toBeVisible();
    await page.getByTestId('home-bonus').evaluate((el) => {
      el.closest('article')?.scrollIntoView({ inline: 'center' });
    });
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'test-results/bonus-card.png' });
  }
});
