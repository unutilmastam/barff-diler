/**
 * B19 PWA sayqal (docs/08): har ilovaning o'z manifesti, iOS splash ekranlari, boshlang'ich
 * ekran (JS'gacha), /install sahifasi (iPhone 3 qadam + Android), iOS banner va 5 kenglikda
 * gorizontal siljish yo'qligi (360/390/768/1024/1280) — skrinshotlar hisobotga qo'shiladi.
 */
import { expect, test, type Page } from '@playwright/test';
import { APPS, type AppId } from '@barff/shared';
import { mockDiler } from './diler-fake';

const APP_DIRS = Object.keys(APPS) as AppId[];
const WIDTHS = [360, 390, 768, 1024, 1280] as const;
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

interface Manifest {
  name: string;
  start_url: string;
  scope: string;
  id: string;
  display: string;
  lang: string;
  icons: { src: string; sizes: string; purpose?: string }[];
}

async function noHorizontalScroll(page: Page, label: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${label}: gorizontal siljish`).toBeLessThanOrEqual(0);
}

test.describe('manifest, ikonkalar, splash', () => {
  for (const app of APP_DIRS) {
    test(`${app}: o'z manifesti va iOS splash`, async ({ request }) => {
      const res = await request.get(`/${app}/manifest.webmanifest`);
      expect(res.ok()).toBe(true);
      const m = (await res.json()) as Manifest;
      expect(m.display).toBe('standalone');
      expect(m.scope).toBe(`/${app}/`);
      expect(m.id).toBe(`/${app}/`);
      expect(m.start_url.startsWith(`/${app}/`)).toBe(true);
      expect(m.lang).toBe('uz');
      const sizes = m.icons.map((i) => `${i.sizes}${i.purpose ? `:${i.purpose}` : ''}`);
      expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512', '512x512:maskable']));
      for (const icon of m.icons) {
        expect((await request.get(`/${app}/${icon.src}`)).ok(), icon.src).toBe(true);
      }

      const html = await (await request.get(`/${app}/`)).text();
      expect(html).toContain('rel="manifest"');
      expect(html).toContain('apple-mobile-web-app-capable');
      expect(html).toContain('viewport-fit=cover');
      // B60: ilovaning o'z yuklanish ekrani (ikonka emas).
      expect(html).toContain(`id="barff-splash" data-app="${app}"`);
      expect(html).toContain('apple-touch-icon');
      const splash = [...html.matchAll(/rel="apple-touch-startup-image"[^>]*href="([^"]+)"/g)];
      // 12 iPhone + 6 iPad (B60: mavzudan qat'i nazar bitta rasm); admin/ombor — gorizontal ham.
      expect(splash.length).toBeGreaterThanOrEqual(18);
      for (const s of [splash[0], splash.at(-1)]) {
        const href = s?.[1] ?? '';
        const r = await request.get(href);
        expect(r.ok(), href).toBe(true);
        expect(r.headers()['content-type']).toBe('image/jpeg');
      }
    });
  }
});

test.describe('/install sahifasi (kirishsiz)', () => {
  for (const app of APP_DIRS) {
    test(`${app}: iPhone 3 qadam + Android`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/${app}/install`);
      await expect(page.getByRole('heading', { name: /iPhone/ })).toBeVisible();
      await expect(page.getByRole('heading', { name: /Android/ })).toBeVisible();
      await expect(page.getByText(/Ulashish/).first()).toBeVisible();
      await expect(page.getByText(/Bosh ekranga/).first()).toBeVisible();
      await expect(page.locator('main').first()).toBeAttached();
    });
  }

  test('ru tilida tarjima qilingan', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('barff-locale', 'ru');
    });
    await page.goto('/kuryer/install');
    await expect(page.getByText(/Поделиться/).first()).toBeVisible();
    await expect(page.getByText(/pwa\./)).toHaveCount(0);
  });
});

test.describe('iOS banner', () => {
  test.use({ userAgent: IPHONE_UA, viewport: { width: 390, height: 844 }, hasTouch: true });

  test("Safari'da ko'rinadi, «Keyinroq» bilan yopiladi va qaytmaydi", async ({ page }) => {
    await mockDiler(page);
    await page.goto('/diler/');
    const banner = page.getByRole('region', { name: /bosh ekranga qo'shing/i });
    await expect(banner).toBeVisible();
    await banner.getByRole('button', { name: 'Keyinroq' }).click();
    await expect(banner).toHaveCount(0);
    await page.reload();
    await expect(page.locator('main').first()).toBeAttached();
    await expect(banner).toHaveCount(0);
  });
});

test.describe('5 kenglik: gorizontal siljish yo‘q', () => {
  for (const width of WIDTHS) {
    test(`${String(width)}px — kirish va o'rnatish sahifalari`, async ({ page }) => {
      await page.setViewportSize({ width, height: width >= 1024 ? 800 : 844 });
      for (const app of APP_DIRS) {
        for (const path of ['login', 'install']) {
          await page.goto(`/${app}/${path}`);
          await expect(page.locator('main').first()).toBeAttached();
          await page.waitForLoadState('networkidle');
          await noHorizontalScroll(page, `${app}/${path}@${String(width)}`);
          if (app === 'diler' || path === 'login') {
            await test.info().attach(`${app}-${path}-${String(width)}`, {
              body: await page.screenshot(),
              contentType: 'image/png',
            });
          }
        }
      }
    });
  }
});
