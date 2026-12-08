/**
 * cPanel (Phusion Passenger) muhitida ishga tushirish yordamchilari — docs/DEPLOY.md.
 * Sof funksiyalar: testlanadi (runtime.test.ts).
 */
import { existsSync, readFileSync } from 'node:fs';

/**
 * `.env` fayl matnini o'qiydi (KEY=VALUE, `#` izoh, '…' / "…" qo'shtirnoq, `export ` prefiksi).
 * Native modul / qo'shimcha kutubxonasiz — Node 20 ning barcha versiyalarida ishlaydi.
 */
export function parseEnvFile(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1] ?? '';
    let value = match[2] ?? '';
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.length >= 2 && value.endsWith(quote)) {
      value = value.slice(1, -1);
      if (quote === '"') value = value.replace(/\\n/g, '\n');
    } else {
      // Qo'shtirnoqsiz qiymatda ` #` dan keyingisi izoh.
      value = value.replace(/\s+#.*$/, '').trim();
    }
    result[key] = value;
  }
  return result;
}

/**
 * `.env` faylni `target` ga yuklaydi. Mavjud o'zgaruvchilar ustidan yozilmaydi
 * (cPanel "Environment variables" yoki CI'dagi qiymatlar ustun).
 * Qaytaradi: yuklangan kalitlar soni (fayl bo'lmasa — null).
 */
export function loadEnvFileInto(path: string, target: NodeJS.ProcessEnv): number | null {
  if (!existsSync(path)) return null;
  const values = parseEnvFile(readFileSync(path, 'utf8'));
  let count = 0;
  for (const [key, value] of Object.entries(values)) {
    if (target[key] === undefined) {
      target[key] = value;
      count++;
    }
  }
  return count;
}

export type ListenTarget = { port: number; host: string } | { path: string };

/**
 * PORT — raqam (oddiy server) yoki Passenger bergan unix socket / named pipe yo'li.
 * Passenger odatda `listen()` ni o'zi ushlaydi; bu — ikkala holatda ham to'g'ri ishlash uchun.
 */
export function listenTarget(port: string, host: string): ListenTarget {
  const trimmed = port.trim();
  if (/^\d+$/.test(trimmed)) return { port: Number(trimmed), host };
  return { path: trimmed };
}

/**
 * Passenger `Application URL = diler.barff.uz/api` bo'lganda ba'zi versiyalar `/api` prefiksini
 * olib tashlab uzatadi (`/v1/health`). Shunday so'rovlarni `/api/...` ga qaytaramiz.
 * Faqat API'ning ma'lum bo'limlari (`/v1`, `/docs`) — boshqa yo'llarga tegilmaydi.
 */
export function normalizeApiUrl(url: string): string {
  return /^\/(?:v1|docs)(?:[/?#]|$)/.test(url) ? `/api${url}` : url;
}

interface IpSource {
  ip: string | undefined;
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string | undefined } | undefined;
}

/**
 * Mijoz IP manzili. Passenger unix socket orqali uzatganda `req.ip` bo'sh bo'lishi mumkin —
 * u holda X-Forwarded-For / X-Real-IP dan olinadi. Hech biri bo'lmasa — 'unknown'.
 */
export function clientIp(req: IpSource): string {
  if (req.ip) return req.ip;
  const forwarded = req.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
  if (first) return first;
  const real = req.headers['x-real-ip'];
  if (typeof real === 'string' && real.trim()) return real.trim();
  return req.socket?.remoteAddress ?? 'unknown';
}
