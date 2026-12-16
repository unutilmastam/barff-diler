import { APPS, PORTAL_APPS } from '@barff/shared';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const html = read('../index.html');
const htaccess = read('../public/.htaccess');

describe('portal (v2)', () => {
  it('4 ta ilova havolasi — PORTAL_APPS bilan bir xil (Diler — asosiy, birinchi)', () => {
    const links = [...html.matchAll(/<a class="portal-link" href="([^"]+)">([^<]+)<\/a>/g)].map(
      (m) => [m[1], m[2]],
    );
    expect(links[0]).toEqual([APPS.diler.base, APPS.diler.name]);
    const key = (l: (string | undefined)[]) => l.join(' ');
    expect(links.map(key).sort()).toEqual(PORTAL_APPS.map((a) => key([a.base, a.name])).sort());
  });

  it('SMY ilovasi, eski /mijoz/ va /apply/ portalda yo‘q; SMY belgisi yo‘q (B35)', () => {
    expect(html).not.toContain(APPS.smy.base);
    expect(html).not.toContain('/mijoz/');
    expect(html).not.toContain('/apply/');
    expect(html).not.toContain('smy-mark');
  });

  it('.htaccess: /mijoz → /diler 301, /apply → / 301, 5 ilova SPA fallback', () => {
    expect(htaccess).toContain('RewriteRule ^mijoz(/(.*))?$ /diler/$2 [R=301,L]');
    expect(htaccess).toContain('RewriteRule ^apply(/.*)?$ / [R=301,L]');
    for (const app of Object.values(APPS)) {
      const id = app.base.replaceAll('/', '');
      expect(htaccess).toMatch(
        new RegExp(`RewriteRule \\^\\([^)]*\\b${id}\\b[^)]*\\)/ /\\$1/index.html`),
      );
    }
  });

  it('B66: xavfsizlik sarlavhalari — HSTS, CSP (object/base/form/frame), COOP, nosniff, DENY', () => {
    expect(htaccess).toMatch(/Strict-Transport-Security "max-age=31536000; includeSubDomains"/);
    expect(htaccess).toMatch(
      /Content-Security-Policy "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"/,
    );
    expect(htaccess).toContain('Cross-Origin-Opener-Policy "same-origin"');
    expect(htaccess).toContain('X-Content-Type-Options "nosniff"');
    expect(htaccess).toContain('X-Frame-Options "DENY"');
  });

  it('/c/<kod> — ommaviy chek sahifasi (docs/14 §4): rewrite, noindex', () => {
    const page = read('../c/index.html');
    expect(htaccess).toContain('RewriteRule ^c/[0-9A-HJKMNP-TV-Z]{10}/?$ /c/index.html [L]');
    expect(htaccess.indexOf('^c/')).toBeLessThan(htaccess.indexOf('RewriteRule ^ /index.html'));
    expect(page).toContain('<meta name="robots" content="noindex" />');
    expect(page).not.toContain('smy-mark');
  });
});

describe('chek sahifasi kuzatuvi (B15)', () => {
  it('masofa, taxminiy vaqt, xarita havolasi', async () => {
    const { distanceText, etaText, mapUrl } = await import('./tracking-card');
    expect(distanceText(320)).toBe('320 m');
    expect(distanceText(2450)).toBe('2,5 km');
    expect(distanceText(null)).toBe('—');
    expect(etaText(0)).toBe('Yetib keldi');
    expect(etaText(610)).toBe('~10 daq');
    const url = mapUrl({
      stage: 'ON_THE_WAY',
      courier: { lat: 41.3, lng: 69.2, course: null, updatedAt: '', stale: false },
      destination: { lat: 41.31, lng: 69.25 },
      distanceM: 4000,
      etaSec: 600,
      before: 0,
      courierName: 'K',
      courierPhone: null,
      vehicle: null,
      arrivedAt: null,
    });
    expect(url).toContain('rtext=41.3,69.2~41.31,69.25');
  });
});
