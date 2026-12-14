#!/usr/bin/env node
/* global Image, document -- page.evaluate ichida (brauzerda) */
/**
 * Har bir ilovaning o'z bosh ekran ikonkasi (docs/08 §2): rangli fon + ilova belgisi + "BARFF".
 * iOS uchun shaffof emas, burchaklar yumaloqlanmaydi (iOS o'zi qiladi).
 *
 *   node scripts/gen-app-icons.mjs
 *
 * Natija (har ilova uchun `apps/<id>/public/icons/`): icon-192.png, icon-512.png,
 * maskable-512.png (Android — belgi xavfsiz zonada), apple-touch-icon-180.png, favicon.svg,
 * boot.webp (index.html dagi boshlang'ich ekran — JS yuklanguncha ko'rinadi, ~10 KB).
 * PNG faqat bosh ekran ikonkasi uchun (iOS SVG qabul qilmaydi); interfeys ikonkalari — SVG.
 * Rasmlar repoga qo'shiladi — CI'da qayta yaratilmaydi.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));
const { chromium } = require('playwright');

const svgInner = (file) =>
  readFileSync(join(root, 'design/icons', file), 'utf8')
    .replace(/^<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '');

// lucide-react (ISC) — admin doskasi va SMY qalqoni
const LAYOUT_DASHBOARD =
  '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>';
const SHIELD_CHECK =
  '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>';

/** Ranglar — design/tokens.css palitrasidan (brf, st-picking, info, st-confirmed). */
const APPS = [
  { id: 'diler', glyph: svgInner('dealer-shop.svg'), from: '#3CC35E', to: '#0B5224' },
  { id: 'ombor', glyph: svgInner('warehouse.svg'), from: '#F5B301', to: '#B86E00' },
  { id: 'kuryer', glyph: svgInner('delivery-truck.svg'), from: '#4D9BFF', to: '#1F4FC8' },
  { id: 'admin', glyph: LAYOUT_DASHBOARD, from: '#23402F', to: '#070F0A', accent: '#34C474' },
  { id: 'smy', glyph: SHIELD_CHECK, from: '#A271FF', to: '#4A22B8' },
];

const font = readFileSync(
  require.resolve('@fontsource/manrope/files/manrope-latin-800-normal.woff2', {
    paths: [join(root, 'packages/ui')],
  }),
).toString('base64');

/** Ikonka SVG'si. `safe` — belgi egallaydigan ulush (maskable uchun kichikroq). */
function iconSvg(app, { safe = 1, wordmark = true } = {}) {
  const g = 470 * safe; // belgi o'lchami (1024 da)
  const gx = (1024 - g) / 2;
  const gy = wordmark ? 330 - g / 2 + 30 * (1 - safe) + 120 : (1024 - g) / 2;
  const stroke = app.accent ?? '#FFFFFF';
  const word = wordmark
    ? `<text x="512" y="${String(800 - 70 * (1 - safe))}" text-anchor="middle" font-family="M" font-weight="800" font-size="${String(118 * safe)}" letter-spacing="${String(10 * safe)}" fill="#FFFFFF">BARFF</text>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${app.from}"/><stop offset="1" stop-color="${app.to}"/></linearGradient>
<radialGradient id="hl" cx="0.25" cy="0.15" r="0.9"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.22"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient>
</defs>
<rect width="1024" height="1024" fill="url(#bg)"/>
<rect width="1024" height="1024" fill="url(#hl)"/>
<svg x="${String(gx)}" y="${String(gy)}" width="${String(g)}" height="${String(g)}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${app.glyph}</svg>
${word}
</svg>`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

/** PNG → WebP (Chromium canvas orqali; sof JS, native modulsiz). */
async function toWebp(png, out) {
  const url = `data:image/png;base64,${png.toString('base64')}`;
  const data = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/webp', 0.85);
  }, url);
  writeFileSync(out, Buffer.from(data.split(',')[1], 'base64'));
}

async function render(svg, size, out) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<!doctype html><style>@font-face{font-family:M;font-weight:800;src:url(data:font/woff2;base64,${font}) format('woff2')}html,body{margin:0;background:#000}svg{display:block;width:${String(size)}px;height:${String(size)}px}</style>${svg}`,
  );
  await page.evaluate('document.fonts.ready');
  return page.screenshot({
    path: out,
    omitBackground: false,
    clip: { x: 0, y: 0, width: size, height: size },
  });
}

// B46: diler, admin, kuryer, ombor ikonkalari — mijoz rasmidan (scripts/app-icons-from-art.py);
// bu skript endi faqat SMY ikonkasini yaratadi (ustidan yozib yubormaslik uchun).
for (const app of APPS.filter((a) => a.id === 'smy')) {
  const dir = join(root, 'apps', app.id, 'public', 'icons');
  mkdirSync(dir, { recursive: true });
  const full = iconSvg(app);
  await render(full, 512, join(dir, 'icon-512.png'));
  await render(full, 192, join(dir, 'icon-192.png'));
  await render(full, 180, join(dir, 'apple-touch-icon-180.png'));
  await toWebp(await render(full, 384), join(dir, 'boot.webp'));
  // Android maskable: doira/tomchi shaklida kesiladi — mazmun markaziy 80% da.
  await render(iconSvg(app, { safe: 0.78 }), 512, join(dir, 'maskable-512.png'));
  // Brauzer yorlig'i: faqat belgi (kichik o'lchamda yozuv o'qilmaydi), shriftsiz SVG.
  writeFileSync(join(dir, 'favicon.svg'), `${iconSvg(app, { wordmark: false, safe: 1.25 })}\n`);
  console.log(`✓ ${app.id}`);
}
await browser.close();
