/**
 * SmyMark (docs/15 §B, CLAUDE.md §17): har bir ilovada bor, kichik va xira, hech narsani to'smaydi.
 * 5 ilova × 4 o'lcham (360/390/768/1280) × 2 ekran (login, kirgandan keyingi asosiy ekran).
 * Belgining to'rtburchagi tugma, havola, ikonka, rasm yoki matn bilan kesishmasligi tekshiriladi;
 * skrinshot hisobotga biriktiriladi.
 */
import { APPS, type AppId, type Role } from '@barff/shared';
import { expect, test, type Page } from '@playwright/test';

const VIEWPORTS = [
  { name: '360', width: 360, height: 780 },
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1280', width: 1280, height: 800 },
] as const;

const APP_IDS = Object.keys(APPS) as AppId[];

function user(role: Role) {
  return {
    id: '01E2EUSER00000000000000000',
    phone: '+998900000001',
    fullName: 'MOCK Foydalanuvchi',
    role,
    locale: 'uz',
    mustChangePassword: false,
  };
}

/** API soxtasi: anonim → refresh 401; kirgan → token + /auth/me. Qolganlari — 404. */
async function mockApi(page: Page, role: Role | null) {
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const key = `${route.request().method()} ${url.pathname.replace(/^\/api\/v1/, '')}`;
    const send = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (key === 'POST /auth/refresh') {
      return role
        ? send(200, { accessToken: 'e2e.access.token', expiresIn: 900, user: user(role) })
        : send(401, { error: { code: 'UNAUTHORIZED', message: 'UNAUTHORIZED' } });
    }
    if (key === 'GET /auth/me' && role) return send(200, user(role));
    // B25: Agent/Ombor/Kuryer login oynasidan oldin maxfiy kod oynasi.
    if (key === 'POST /auth/device/start') return send(200, { deviceToken: 'e'.repeat(43) });
    if (key === 'POST /auth/device/status') {
      return send(200, { required: true, status: 'PENDING', attemptsLeft: 3, appealSent: false });
    }
    if (url.pathname.endsWith('/products') || url.pathname.endsWith('/categories')) {
      return send(200, url.pathname.endsWith('/products') ? { items: [], total: 0, page: 1 } : []);
    }
    return send(404, { error: { code: 'NOT_FOUND', message: 'e2e' } });
  });
}

interface Overlap {
  tag: string;
  text: string;
}

interface MarkReport {
  rect: { x: number; y: number; width: number; height: number };
  fontSize: string;
  opacity: string;
  pointerEvents: string;
  hits: Overlap[];
}

/**
 * Ko'rinadigan har bir belgi uchun: o'lchami, uslubi va u bilan kesishgan ko'rinadigan elementlar
 * (belgining o'zi va ota-konteynerlaridan tashqari). Sidebar va tab bar ikkalasi DOM'da bo'lishi
 * mumkin — CSS bilan yashiringani hisobga olinmaydi.
 */
function inspectMarks(page: Page) {
  return page.evaluate((): MarkReport[] => {
    const SELECTOR =
      'a,button,input,select,textarea,label,[role=button],[role=link],[role=tab],svg,img,h1,h2,h3,h4,p,li';
    const shown = (el: Element) =>
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      el.getBoundingClientRect().width > 0;
    const marks = [...document.querySelectorAll<HTMLElement>('[data-smy-mark], .smy-mark')].filter(
      shown,
    );
    return marks.map((mark) => {
      const m = mark.getBoundingClientRect();
      const cs = getComputedStyle(mark);
      const intersects = (r: DOMRect) =>
        r.width > 0 &&
        r.height > 0 &&
        r.left < m.right - 0.5 &&
        r.right > m.left + 0.5 &&
        r.top < m.bottom - 0.5 &&
        r.bottom > m.top + 0.5;
      const hits: Overlap[] = [];
      const consider = (el: Element, rects: DOMRect[]) => {
        if (el === mark || el.contains(mark) || mark.contains(el)) return;
        if (el.closest('.sr-only') || !shown(el)) return;
        if (rects.some(intersects)) {
          hits.push({
            tag: el.tagName.toLowerCase(),
            text: (el.textContent || '').trim().slice(0, 40),
          });
        }
      };
      for (const el of document.querySelectorAll(SELECTOR)) {
        consider(el, [el.getBoundingClientRect()]);
      }
      // Har qanday matn tuguni (span/div ichidagi yorliqlar ham)
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const parent = n.parentElement;
        if (!parent || !(n.textContent ?? '').trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        consider(parent, [...range.getClientRects()]);
      }
      return {
        rect: { x: m.x, y: m.y, width: m.width, height: m.height },
        fontSize: cs.fontSize,
        opacity: cs.opacity,
        pointerEvents: cs.pointerEvents,
        hits,
      };
    });
  });
}

async function check(page: Page, label: string) {
  await page.evaluate(() => document.fonts.ready);
  const marks = await inspectMarks(page);
  await test.info().attach(label, {
    body: await page.screenshot({ fullPage: false }),
    contentType: 'image/png',
  });
  expect(marks.length, `${label}: ko‘rinadigan SmyMark yo‘q`).toBeGreaterThan(0);
  for (const mark of marks) {
    expect(mark.pointerEvents, 'belgi bosishni to‘smasligi kerak').toBe('none');
    expect(parseFloat(mark.fontSize), 'belgi kichik (≤ 12px)').toBeLessThanOrEqual(12);
    expect(Number(mark.opacity), 'belgi xira (≤ 0.5)').toBeLessThanOrEqual(0.5);
    expect(mark.hits, `${label}: belgi to‘sayapti`).toEqual([]);
  }
}

for (const vp of VIEWPORTS) {
  test.describe(`${vp.name}px`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('portal', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('link', { name: 'BARFF Agent' })).toBeVisible();
      await check(page, `portal-${vp.name}`);
    });

    for (const id of APP_IDS) {
      const app = APPS[id];
      const role = app.roles[0];

      test(`${id}: login`, async ({ page }) => {
        await mockApi(page, null);
        await page.goto(app.base);
        await expect(page.getByRole('heading', { name: 'Kirish' })).toBeVisible();
        await check(page, `${id}-login-${vp.name}`);
      });

      test(`${id}: asosiy ekran (${role ?? '-'})`, async ({ page }) => {
        test.skip(!role, 'rol yo‘q');
        if (!role) return;
        await mockApi(page, role);
        await page.goto(app.base);
        await expect(page.locator('[data-smy-mark]').first()).toBeAttached();
        await page.waitForLoadState('networkidle');
        await check(page, `${id}-home-${vp.name}`);
      });
    }
  });
}
