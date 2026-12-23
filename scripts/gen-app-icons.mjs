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

// lucide-react (ISC) — admin doskasi
const LAYOUT_DASHBOARD =
  '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>';

/** Ranglar — design/tokens.css palitrasidan (brf, st-picking, info, st-confirmed). */
const APPS = [
  { id: 'diler', glyph: svgInner('dealer-shop.svg'), from: '#3CC35E', to: '#0B5224' },
  { id: 'ombor', glyph: svgInner('warehouse.svg'), from: '#F5B301', to: '#B86E00' },
  { id: 'kuryer', glyph: svgInner('delivery-truck.svg'), from: '#4D9BFF', to: '#1F4FC8' },
  { id: 'admin', glyph: LAYOUT_DASHBOARD, from: '#23402F', to: '#070F0A', accent: '#34C474' },
  { id: 'smy', glyph: '', from: '#1B1E2B', to: '#10121B' },
];

const font = readFileSync(
  require.resolve('@fontsource/manrope/files/manrope-latin-800-normal.woff2', {
    paths: [join(root, 'packages/ui')],
  }),
).toString('base64');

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

/**
 * B108: SMY CONTROL belgisi — olti burchak ichida "S" (apps/smy/src/brand/SmyLogo.tsx bilan bir
 * xil chizma). Ikonka: qora fon (#10121B, sidebar rangi) + qizil nur + belgi; favicon — faqat belgi.
 */
const SMY_LOGO = (id = 's') =>
  `<defs><linearGradient id="${id}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF3B52"/><stop offset="1" stop-color="#C9152C"/></linearGradient><linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#C9CDD6"/></linearGradient></defs><path d="M32 2 58 17v30L32 62 6 47V17Z" fill="url(#${id}r)"/><path d="M32 9 52 20.5v23L32 55 12 43.5v-23Z" fill="#10121B"/><path d="M47 19.5H26l-9 5.25 10 5.75M37 33.5l10 5.75-9 5.25H17" fill="none" stroke="url(#${id}w)" stroke-width="7" stroke-linejoin="bevel"/><path d="m26.2 30 11.6 6.6" stroke="url(#${id}r)" stroke-width="7"/>`;

function smyIconSvg({ safe = 1 } = {}) {
  const g = 600 * safe;
  const x = (1024 - g) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs><radialGradient id="glow" cx="0.5" cy="0.55" r="0.6"><stop offset="0" stop-color="#E91E36" stop-opacity="0.45"/><stop offset="1" stop-color="#E91E36" stop-opacity="0"/></radialGradient>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1B1E2B"/><stop offset="1" stop-color="#10121B"/></linearGradient></defs>
<rect width="1024" height="1024" fill="url(#bg)"/>
<rect width="1024" height="1024" fill="url(#glow)"/>
<svg x="${String(x)}" y="${String(x)}" width="${String(g)}" height="${String(g)}" viewBox="0 0 64 64">${SMY_LOGO()}</svg>
</svg>`;
}

// B46: diler, admin, kuryer, ombor ikonkalari — mijoz rasmidan (scripts/app-icons-from-art.py);
// bu skript endi faqat SMY ikonkasini yaratadi (ustidan yozib yubormaslik uchun).
for (const app of APPS.filter((a) => a.id === 'smy')) {
  const dir = join(root, 'apps', app.id, 'public', 'icons');
  mkdirSync(dir, { recursive: true });
  const full = smyIconSvg();
  await render(full, 512, join(dir, 'icon-512.png'));
  await render(full, 192, join(dir, 'icon-192.png'));
  await render(full, 180, join(dir, 'apple-touch-icon-180.png'));
  await toWebp(await render(full, 384), join(dir, 'boot.webp'));
  // Android maskable: doira/tomchi shaklida kesiladi — mazmun markaziy 80% da.
  await render(smyIconSvg({ safe: 0.72 }), 512, join(dir, 'maskable-512.png'));
  // Brauzer yorlig'i: faqat belgi (kichik o'lchamda yozuv o'qilmaydi), shriftsiz SVG.
  writeFileSync(
    join(dir, 'favicon.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${SMY_LOGO()}</svg>\n`,
  );
  console.log(`✓ ${app.id}`);
}
await browser.close();
