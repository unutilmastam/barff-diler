/**
 * B95: IP → davlat (O'zbekiston, Tojikiston, Rossiya) va "nuqta O'zbekiston hududidami".
 * Sof JS, tashqi xizmatsiz (cPanel). Ma'lumot: `scripts/geo-update.mjs` yaratgan fayllar.
 */
import { IP_DATA, IP_DATA_DATE } from './ip-data';
import { UZ_BORDER } from './uz-border';

export type GeoCountry = 'UZ' | 'TJ' | 'RU';
export { IP_DATA_DATE };

interface Ranges<T extends number | bigint> {
  starts: T[];
  ends: T[];
  country: GeoCountry[];
}

function v4ToNum(ip: string): number | null {
  const p = ip.split('.');
  if (p.length !== 4) return null;
  let n = 0;
  for (const s of p) {
    if (!/^\d{1,3}$/.test(s)) return null;
    const v = Number(s);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

function v6ToBig(ip: string): bigint | null {
  if (!ip.includes(':')) return null;
  const s = (ip.split('%')[0] ?? '').toLowerCase();
  const parts = s.split('::');
  if (parts.length > 2) return null;
  const a = parts[0] ? parts[0].split(':') : [];
  const b = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  const missing = 8 - a.length - b.length;
  if (parts.length === 1 ? missing !== 0 : missing < 1) return null;
  const full = [...a, ...Array<string>(parts.length === 2 ? missing : 0).fill('0'), ...b];
  let n = 0n;
  for (const g of full) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    n = (n << 16n) + BigInt(parseInt(g, 16));
  }
  return n;
}

let v4: Ranges<number> | null = null;
let v6: Ranges<bigint> | null = null;

function build() {
  const r4: [number, number, GeoCountry][] = [];
  const r6: [bigint, bigint, GeoCountry][] = [];
  for (const [code, data] of Object.entries(IP_DATA) as [
    GeoCountry,
    { v4: string; v6: string },
  ][]) {
    for (const c of data.v4.split(' ')) {
      const [addr = '', bits = '32'] = c.split('/');
      const start = v4ToNum(addr);
      if (start === null) continue;
      const size = 2 ** (32 - Number(bits));
      r4.push([start, start + size - 1, code]);
    }
    for (const c of data.v6.split(' ')) {
      const [addr = '', bits = '128'] = c.split('/');
      const start = v6ToBig(addr);
      if (start === null) continue;
      const size = 1n << BigInt(128 - Number(bits));
      r6.push([start, start + size - 1n, code]);
    }
  }
  r4.sort((x, y) => x[0] - y[0]);
  r6.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  v4 = { starts: r4.map((r) => r[0]), ends: r4.map((r) => r[1]), country: r4.map((r) => r[2]) };
  v6 = { starts: r6.map((r) => r[0]), ends: r6.map((r) => r[1]), country: r6.map((r) => r[2]) };
}

function find<T extends number | bigint>(r: Ranges<T>, n: T): GeoCountry | null {
  let lo = 0;
  let hi = r.starts.length - 1;
  let at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = r.starts[mid];
    if (v !== undefined && v <= n) {
      at = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (at < 0) return null;
  const end = r.ends[at];
  return end !== undefined && n <= end ? (r.country[at] ?? null) : null;
}

/** Ichki/xususiy manzil (server o'zi, lokal tarmoq, test) — davlat tekshirilmaydi. */
export function isPrivateIp(ip: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  const n = v4ToNum(mapped ?? ip);
  if (n !== null) {
    const a = Math.floor(n / 16777216);
    const b = Math.floor(n / 65536) % 256;
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  const big = v6ToBig(ip);
  if (big === null) return true; // tushunarsiz manzil — tashqi emas
  return big === 1n || big === 0n || big >> 121n === 0x7en || big >> 118n === 0x3fan;
}

/** IP qaysi davlatniki (UZ/TJ/RU), boshqa yoki noma'lum bo'lsa `null`. */
export function countryOfIp(ip: string): GeoCountry | null {
  if (!v4 || !v6) build();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  const n = v4ToNum(mapped ?? ip);
  if (n !== null) return v4 ? find(v4, n) : null;
  const big = v6ToBig(ip);
  return big !== null && v6 ? find(v6, big) : null;
}

function inRing(ring: readonly number[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i] ?? 0;
    const yi = ring[i + 1] ?? 0;
    const xj = ring[j] ?? 0;
    const yj = ring[j + 1] ?? 0;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Nuqta O'zbekiston hududidami (eksklavlar hisobga olinadi, anklavlar — tashqarida). */
export function inUzbekistan(lat: number, lng: number): boolean {
  return UZ_BORDER.some((poly) => {
    const [outer, ...holes] = poly;
    return !!outer && inRing(outer, lng, lat) && !holes.some((h) => inRing(h, lng, lat));
  });
}
