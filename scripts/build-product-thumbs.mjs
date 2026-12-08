/* global Image, document -- page.evaluate ichida brauzerda bajariladi */
/**
 * Mahsulot rasmlaridan yengil WebP nusxalar (login kollaji, katalog kartalari uchun).
 * Native modul ishlatilmaydi (CLAUDE.md §14): o'lchash Chromium canvas'da (Playwright).
 * Faqat dev vositasi — natijalar repoga yoziladi, serverda ishlamaydi.
 *
 *   node scripts/build-product-thumbs.mjs
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';

// Playwright repoga qo'shilmagan (og'ir) — global o'rnatilganidan foydalaniladi.
const require = createRequire(import.meta.url);
const globalRoot = execSync('npm root -g').toString().trim();
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), globalRoot] }));

const ROOT = new URL('../assets/products/', import.meta.url).pathname;
const SIZE = 480;
const QUALITY = 0.8;
// BARFF tasdiqlamaguncha ishlatilmaydi (CLAUDE.md "Brend aktivlari").
const SKIP = new Set(['qulupnay-ananas']);

const browser = await chromium.launch();
const page = await browser.newPage();
for (const slug of readdirSync(ROOT)) {
  if (SKIP.has(slug)) continue;
  const src = readdirSync(join(ROOT, slug)).find((f) => f.endsWith('-front.png'));
  if (!src) continue;
  const out = join(ROOT, slug, src.replace(/\.png$/, `-${SIZE}.webp`));
  const dataUrl = `data:image/png;base64,${readFileSync(join(ROOT, slug, src)).toString('base64')}`;
  const webp = await page.evaluate(
    async ({ dataUrl, size, quality }) => {
      const img = new Image();
      img.src = dataUrl;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = size;
      c.height = Math.round((img.height / img.width) * size);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/webp', quality);
    },
    { dataUrl, size: SIZE, quality: QUALITY },
  );
  writeFileSync(out, Buffer.from(webp.split(',')[1], 'base64'));
  console.log(`${existsSync(out) ? '✓' : '✗'} ${out.replace(ROOT, '')}`);
}
await browser.close();
