#!/usr/bin/env node
/**
 * B95: davlat IP manzillari va O'zbekiston chegarasini yangilash (qo'lda, kerak bo'lganda):
 *   node scripts/geo-update.mjs
 * Manbalar (ikkalasi ham ochiq litsenziya):
 *  - IP: github.com/ipverse/rir-ip (CC0) — RIR (RIPE NCC) taqsimot ro'yxatlaridan.
 *  - Chegara: Natural Earth 1:10m (public domain).
 * Natija: apps/api/src/lib/geo/{ip-data,uz-border}.ts — qo'lda tahrirlanmaydi.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps/api/src/lib/geo');
const COUNTRIES = ['uz', 'tj', 'ru'];
const RAW = 'https://raw.githubusercontent.com';

async function text(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.text();
}
const cidrs = (t) =>
  t
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

const today = new Date().toISOString().slice(0, 10);
let ip = `// Avtomatik: scripts/geo-update.mjs (${today}). Manba: ipverse/rir-ip (CC0). Qo'lda tahrirlamang.\n`;
ip += `export const IP_DATA_DATE = '${today}';\n`;
ip += 'export const IP_DATA: Record<string, { v4: string; v6: string }> = {\n';
for (const c of COUNTRIES) {
  const v4 = cidrs(await text(`${RAW}/ipverse/rir-ip/master/country/${c}/ipv4-aggregated.txt`));
  const v6 = cidrs(await text(`${RAW}/ipverse/rir-ip/master/country/${c}/ipv6-aggregated.txt`));
  if (v4.length < 20) throw new Error(`${c}: IPv4 ro'yxati juda qisqa`);
  ip += `  ${c.toUpperCase()}: {\n    v4: '${v4.join(' ')}',\n    v6: '${v6.join(' ')}',\n  },\n`;
  console.log(`${c}: ${v4.length} IPv4, ${v6.length} IPv6`);
}
ip += '};\n';
writeFileSync(join(out, 'ip-data.ts'), ip);

const ne = JSON.parse(
  await text(`${RAW}/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson`),
);
const uzb = ne.features.find((f) => f.properties.ADM0_A3 === 'UZB');
if (!uzb) throw new Error('UZB topilmadi');
const polys =
  uzb.geometry.type === 'MultiPolygon' ? uzb.geometry.coordinates : [uzb.geometry.coordinates];
// Har ko'pburchak: [tashqi halqa, ...teshiklar (boshqa davlat anklavlari)];
// halqa — [lng, lat, lng, lat, ...] (4 xona ≈ 11 m).
const rings = polys.map((p) =>
  p.map((ring) => ring.flatMap(([x, y]) => [Number(x.toFixed(4)), Number(y.toFixed(4))])),
);
let border = `// Avtomatik: scripts/geo-update.mjs (${today}). Manba: Natural Earth 1:10m (public domain).\n`;
border +=
  '/** O‘zbekiston chegarasi (eksklavlar bilan): ko‘pburchaklar → halqalar (1-si tashqi, qolgani teshik) → [lng, lat, ...]. */\n';
border += `export const UZ_BORDER: readonly (readonly (readonly number[])[])[] = ${JSON.stringify(rings)};\n`;
writeFileSync(join(out, 'uz-border.ts'), border);
console.log(`chegara: ${rings.map((p) => p.map((r) => r.length / 2).join('+')).join(', ')} nuqta`);
