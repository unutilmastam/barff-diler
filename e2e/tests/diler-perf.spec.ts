/**
 * Tezlik (docs/15 §C.11): asosiy Diler stsenariylari CPU ×4 sekinlashtirish bilan.
 * Tugma javobi — Event Timing API (INP bilan bir xil o'lchov: kiritish → keyingi chizish),
 * layout siljishi (CLS) ≤ 0,05. Maqsad: INP ≤ 100 ms (o'rta Android). CPU ×4 emulyatsiya
 * (GPU'siz headless, sekin CI mashinasi) haqiqiy telefondan sekinroq — shuning uchun test
 * chegaralari regressiya qo'riqchisi: o'rtacha ≤ 200 ms, eng sekin ≤ 350 ms (docs/SAVOLLAR.md #121).
 */
import { expect, test, type Page } from '@playwright/test';
import { mockDiler, PRODUCTS } from './diler-fake';

const MEDIAN_LIMIT_MS = 200;
const WORST_LIMIT_MS = 350;
const CLS_LIMIT = 0.05;

declare global {
  interface Window {
    __perf: { interactions: { name: string; duration: number }[]; cls: number };
  }
}

async function slowDown(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.addInitScript(() => {
    window.__perf = { interactions: [], cls: 0 };
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as PerformanceEventTiming[]) {
        if (e.interactionId)
          window.__perf.interactions.push({ name: e.name, duration: e.duration });
      }
    }).observe({ type: 'event', buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      })[]) {
        if (!e.hadRecentInput) window.__perf.cls += e.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
}

async function report(page: Page, label: string) {
  // Oxirgi kuzatuv yozuvlari yetib kelsin.
  await page.waitForTimeout(300);
  const perf = await page.evaluate(() => window.__perf);
  // Bitta bosish = pointerdown/pointerup/click — bir xil davomiylik; `click` lar olinadi.
  const clicks = perf.interactions
    .filter((i) => i.name === 'click')
    .map((i) => i.duration)
    .sort((a, b) => a - b);
  expect(clicks.length, `${label}: bosishlar o'lchandi`).toBeGreaterThan(0);
  const worst = clicks.at(-1) ?? 0;
  const median = clicks[Math.floor(clicks.length / 2)] ?? 0;
  await test.info().attach(`${label}.json`, {
    body: JSON.stringify({ medianMs: median, worstMs: worst, cls: perf.cls, clicks }, null, 2),
    contentType: 'application/json',
  });
  expect(median, `${label}: o'rtacha tugma javobi ${String(median)} ms`).toBeLessThanOrEqual(
    MEDIAN_LIMIT_MS,
  );
  expect(worst, `${label}: eng sekin tugma javobi ${String(worst)} ms`).toBeLessThanOrEqual(
    WORST_LIMIT_MS,
  );
  expect(perf.cls, `${label}: CLS`).toBeLessThanOrEqual(CLS_LIMIT);
}

test.describe('Diler tezligi · CPU ×4', () => {
  test.describe.configure({ mode: 'serial' });
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('katalog: savatga qo‘shish, miqdor, savat', async ({ page }) => {
    await mockDiler(page);
    await slowDown(page);
    await page.goto('/diler/');
    await expect(page.locator('main').first()).toBeAttached();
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
    const plus = page.getByRole('button', { name: "Ko'paytirish" }).first();
    for (let i = 0; i < 3; i++) await plus.click();
    await page.getByRole('link', { name: /Savatga o'tish/ }).click();
    await expect(page.getByRole('heading', { name: /Savat/ }).first()).toBeVisible();
    await report(page, 'katalog-savat');
  });

  test('tab almashish: Bosh → Mahsulotlar → Mijozlar → Bosh', async ({ page }) => {
    await mockDiler(page);
    await slowDown(page);
    await page.goto('/diler/');
    await expect(page.locator('main').first()).toBeAttached();
    const nav = page.getByRole('navigation').last();
    for (const name of [/Mahsulotlar/, /Mijoz/, /Bosh/]) {
      await nav.getByRole('link', { name }).first().click();
      await page.waitForLoadState('networkidle');
    }
    await report(page, 'tablar');
  });

  test('B23: qayta ochish — sovuq server kutilmaydi, ekran keshdan', async ({ page }) => {
    const api = await mockDiler(page);
    await page.goto('/diler/');
    // B41: bosh sahifa ma'lumoti (keshdan) — "So'nggi buyurtmalar" sarlavhasi.
    await expect(page.getByRole('heading', { name: "So'nggi buyurtmalar" })).toBeVisible();
    // Kesh yozilsin (so'rov keshi 1 s kechikib saqlanadi).
    await page.waitForTimeout(1500);
    api.refreshDelayMs = 4000;
    const started = Date.now();
    await page.reload({ waitUntil: 'commit' });
    await expect(page.getByRole('heading', { name: "So'nggi buyurtmalar" })).toBeVisible({
      timeout: 3000,
    });
    const ms = Date.now() - started;
    console.log(`qayta ochish: ${String(ms)} ms`);
    await test.info().attach('qayta-ochish.json', {
      body: JSON.stringify({ ms }),
      contentType: 'application/json',
    });
    // Server 4 s javob bermaydi — ekran undan ancha oldin (CI zaxirasi bilan).
    expect(ms, `qayta ochish ${String(ms)} ms`).toBeLessThan(2500);
  });
});
