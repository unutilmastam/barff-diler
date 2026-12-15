/**
 * E2E uchun statik server: `deploy/web` (scripts/assemble-web.sh natijasi) ni production
 * .htaccess kabi beradi — har bir ilova o'z index.html'iga (SPA fallback), /api — 404
 * (testlar API'ni `page.route` bilan soxtalashtiradi). Faqat test; productionda Apache.
 * B20: `E2E_API_URL` berilsa — /api haqiqiy API'ga uzatiladi (to'liq oqim testlari, tests-full/).
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { createGzip } from 'node:zlib';
import { extname, join, normalize, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', 'deploy', 'web');
const PORT = Number(process.env.E2E_PORT ?? 4310);
const API = process.env.E2E_API_URL ? new URL(process.env.E2E_API_URL) : null;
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
  '.jpg': 'image/jpeg',
};

const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.webmanifest', '.json']);

if (!existsSync(join(ROOT, 'index.html'))) {
  throw new Error(`${ROOT} topilmadi — avval: pnpm build && scripts/assemble-web.sh deploy/web`);
}

function isFile(p: string) {
  return existsSync(p) && statSync(p).isFile();
}

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = decodeURIComponent(url.pathname);
  if (path.startsWith('/api/') && API) {
    const upstream = request(
      {
        host: API.hostname,
        port: API.port,
        method: req.method,
        path: req.url,
        headers: { ...req.headers, host: API.host },
      },
      (r) => {
        res.writeHead(r.statusCode ?? 502, r.headers);
        r.pipe(res);
      },
    );
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(upstream);
    return;
  }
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
  // Production .htaccess kabi: mod_deflate (matn) + hash'li assets uchun immutable kesh.
  const ext = extname(file);
  const headers: Record<string, string> = {
    'content-type': TYPES[ext] ?? 'application/octet-stream',
    'cache-control': path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  };
  const gzip = COMPRESSIBLE.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  if (gzip) {
    headers['content-encoding'] = 'gzip';
    headers.vary = 'Accept-Encoding';
  }
  res.writeHead(200, headers);
  const stream = createReadStream(file);
  if (gzip) stream.pipe(createGzip()).pipe(res);
  else stream.pipe(res);
}).listen(PORT, () => {
  console.log(`e2e static: http://localhost:${PORT}`);
});
