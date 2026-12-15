#!/usr/bin/env node
/**
 * iOS splash ekranlari (docs/08 §3, B60): ilovaning yuklanish ekrani (rang + SVG rasm) —
 * HTML splash bilan bir xil (packages/core/vite/splash-screen.ts), faqat animatsiyasiz.
 *
 *   node --experimental-strip-types scripts/gen-splash.mjs          # barcha ilovalar
 *   node --experimental-strip-types scripts/gen-splash.mjs diler    # bitta ilova
 *
 * Natija: `apps/<ilova>/public/splash/*.jpg` (repoga qo'shiladi, CI'da qayta yaratilmaydi).
 * Ranglar — design/tokens.css. Faqat Playwright —
 * native modul yo'q (CLAUDE.md §14).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { splashEntries } from '../packages/core/vite/splash.ts';
import { splashCss, splashMarkup } from '../packages/core/vite/splash-screen.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));
const { chromium } = require('playwright');

const APPS = ['diler', 'admin', 'ombor', 'kuryer', 'smy'];
const only = process.argv[2];
const apps = APPS.filter((a) => !only || a === only);

const fontFile = (w) =>
  readFileSync(
    require.resolve(`@fontsource/inter/files/inter-latin-${String(w)}-normal.woff2`, {
      paths: [join(root, 'packages/ui')],
    }),
  ).toString('base64');
const fonts = [600, 800]
  .map(
    (w) =>
      `@font-face{font-family:Inter;font-weight:${String(w)};src:url(data:font/woff2;base64,${fontFile(w)}) format('woff2')}`,
  )
  .join('');
const tokens = readFileSync(join(root, 'design', 'tokens.css'), 'utf8');

const browser = await chromium.launch();

for (const app of apps) {
  const dir = join(root, 'apps', app, 'public', 'splash');
  mkdirSync(dir, { recursive: true });
  for (const e of splashEntries(app)) {
    const land = e.orientation === 'landscape';
    const w = land ? e.device.h : e.device.w;
    const h = land ? e.device.w : e.device.h;
    const page = await browser.newPage({
      viewport: { width: w, height: h },
      deviceScaleFactor: e.device.dpr,
    });
    await page.setContent(
      `<!doctype html><html><style>${fonts}${tokens}html,body{margin:0;height:100%}${splashCss(app)}</style>` +
        `<body>${splashMarkup(app, { still: true })}</body></html>`,
    );
    await page.evaluate('document.fonts.ready');
    const shot = await page.screenshot({ type: 'jpeg', quality: 82 });
    await page.close();
    writeFileSync(join(dir, e.file), shot);
  }
  console.log(`✓ ${app}`);
}
await browser.close();
