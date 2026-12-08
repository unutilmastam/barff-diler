/**
 * E2E uchun statik server: `deploy/web` (scripts/assemble-web.sh natijasi) ni production
 * .htaccess kabi beradi — har bir ilova o'z index.html'iga (SPA fallback), /api — 404
 * (testlar API'ni `page.route` bilan soxtalashtiradi). Faqat test; productionda Apache.
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', 'deploy', 'web');
const PORT = Number(process.env.E2E_PORT ?? 4310);
// packages/shared APPS bilan bir xil (tests/apps.spec tekshiradi). Node bu faylni to'g'ridan-to'g'ri ishga tushiradi.
export const APP_DIRS = ['diler', 'admin', 'ombor', 'kuryer', 'smy'];

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.webp': 'image/webp',
  '.png': 'image/png',
};

if (!existsSync(join(ROOT, 'index.html'))) {
  throw new Error(`${ROOT} topilmadi — avval: pnpm build && scripts/assemble-web.sh deploy/web`);
}

function isFile(p: string) {
  return existsSync(p) && statSync(p).isFile();
}

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = decodeURIComponent(url.pathname);
  if (path.startsWith('/api/')) {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end('{"error":{"code":"NOT_FOUND","message":"e2e"}}');
    return;
  }
  let file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT)) {
    res.writeHead(400).end();
    return;
  }
  if (!isFile(file)) {
    const app = APP_DIRS.find((id) => path === `/${id}` || path.startsWith(`/${id}/`));
    if (path.includes('/assets/')) file = '';
    else file = app ? join(ROOT, app, 'index.html') : join(ROOT, 'index.html');
  }
  if (!file || !isFile(file)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}).listen(PORT, () => {
  console.log(`e2e static: http://localhost:${PORT}`);
});
