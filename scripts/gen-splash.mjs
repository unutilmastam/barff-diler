#!/usr/bin/env node
/**
 * iOS splash ekranlari (docs/08 §3): markazda ilova ikonkasi + nomi, fon `--bg`.
 *
 *   node --experimental-strip-types scripts/gen-splash.mjs          # barcha ilovalar
 *   node --experimental-strip-types scripts/gen-splash.mjs diler    # bitta ilova
 *
 * Natija: `apps/<ilova>/public/splash/*.png` (repoga qo'shiladi, CI'da qayta yaratilmaydi).
 * Avval `node scripts/gen-app-icons.mjs` (ikonka shu yerdan olinadi). Faqat Playwright —
 * native modul yo'q (CLAUDE.md §14).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPLASH_BG, splashEntries } from '../packages/core/vite/splash.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));
const { chromium } = require('playwright');
// Sof JS PNG siqish (palitra, 64 rang): fayl ~10 marta kichik — bir xil fon + ikonka.
const UPNG = require('upng-js');

const NAMES = {
  diler: 'BARFF Agent',
  admin: 'BARFF Admin',
  ombor: 'BARFF Ombor',
  kuryer: 'BARFF Kuryer',
  smy: 'SMY Control',
};
const only = process.argv[2];
const apps = Object.keys(NAMES).filter((a) => !only || a === only);

const font = readFileSync(
  require.resolve('@fontsource/manrope/files/manrope-latin-800-normal.woff2', {
    paths: [join(root, 'packages/ui')],
  }),
).toString('base64');

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

for (const app of apps) {
  const dir = join(root, 'apps', app, 'public', 'splash');
  mkdirSync(dir, { recursive: true });
  const icon = readFileSync(join(root, 'apps', app, 'public', 'icons', 'icon-512.png')).toString(
    'base64',
  );
  for (const e of splashEntries(app)) {
    const land = e.orientation === 'landscape';
    const w = (land ? e.device.h : e.device.w) * e.device.dpr;
    const h = (land ? e.device.w : e.device.h) * e.device.dpr;
    const unit = Math.min(w, h) / 100; // o'lchamlar qisqa tomonga nisbatan
    const dark = e.theme === 'dark';
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<!doctype html><style>
@font-face{font-family:M;font-weight:800;src:url(data:font/woff2;base64,${font}) format('woff2')}
html,body{margin:0;height:100%}
body{background:${SPLASH_BG[e.theme]};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${String(unit * 5)}px;font-family:M}
img{position:relative;width:${String(unit * 30)}px;height:${String(unit * 30)}px;border-radius:${String(unit * 6.8)}px}
p{position:relative;margin:0;font-weight:800;font-size:${String(unit * 6.4)}px;letter-spacing:-.02em;color:${dark ? '#F1F7F2' : '#0F1A13'}}
</style><img src="data:image/png;base64,${icon}"><p>${NAMES[app]}</p>`);
    await page.evaluate('document.fonts.ready');
    const shot = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: h } });
    const img = UPNG.decode(shot);
    const png = UPNG.encode(UPNG.toRGBA8(img), w, h, 64);
    writeFileSync(join(dir, e.file), Buffer.from(png));
  }
  console.log(`✓ ${app}`);
}
await browser.close();
