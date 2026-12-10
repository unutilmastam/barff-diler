/**
 * Minimal XLSX o'quvchi (B20 import): birinchi varaqning katakchalari → satrlar jadvali.
 * Sof JS (node:zlib). Excel, Google Sheets va LibreOffice fayllari: umumiy satrlar (sharedStrings),
 * inline satrlar, sonlar, mantiqiy qiymatlar, formula natijasi. Formatlash/sanalar e'tiborsiz.
 */
import { inflateRawSync } from 'node:zlib';

/** Zip bombadan himoya. */
const MAX_UNPACKED = 25 * 1024 * 1024;
export const XLSX_MAX_ROWS = 5000;

export class XlsxReadError extends Error {}

function unzip(buf: Buffer): Map<string, Buffer> {
  // End of central directory — oxirgi 64 KB ichida.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new XlsxReadError('Fayl XLSX emas');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) {
      throw new XlsxReadError('XLSX arxivi buzilgan');
    }
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    // Faqat kerakli fayllar.
    if (!/^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(name)) continue;
    total += size;
    if (total > MAX_UNPACKED) throw new XlsxReadError('Fayl juda katta');
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) {
      throw new XlsxReadError('XLSX arxivi buzilgan');
    }
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + compSize);
    if (method === 0) out.set(name, Buffer.from(data));
    else if (method === 8) out.set(name, inflateRawSync(data, { maxOutputLength: MAX_UNPACKED }));
    else throw new XlsxReadError('XLSX siqish usuli qo‘llab-quvvatlanmaydi');
  }
  return out;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function unescape(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    if (e.startsWith('#')) {
      const code =
        e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    return ENTITIES[e.toLowerCase()] ?? '';
  });
}

/** `<si>` yoki `<is>` ichidagi barcha `<t>` (rich text bo'laklari ham). */
function text(xml: string): string {
  let s = '';
  for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) s += m[1] ?? '';
  return unescape(s);
}

function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

/** Birinchi varaq: `rows[i][j]` — matn (bo'sh katak — ''). Bo'sh qatorlar ham saqlanadi (raqam mos bo'lsin). */
export function readXlsx(buf: Buffer): string[][] {
  const files = unzip(buf);
  const sheetName = [...files.keys()]
    .filter((k) => k.startsWith('xl/worksheets/'))
    .sort((a, b) => Number(/\d+/.exec(a)?.[0]) - Number(/\d+/.exec(b)?.[0]))[0];
  if (!sheetName) throw new XlsxReadError('Faylda varaq topilmadi');
  const shared: string[] = [];
  const ss = files.get('xl/sharedStrings.xml')?.toString('utf8');
  if (ss) for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(text(m[1] ?? ''));

  const xml = files.get(sheetName)?.toString('utf8') ?? '';
  const rows: string[][] = [];
  for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rAttr = /\br="(\d+)"/.exec(rm[1] ?? '');
    const r = rAttr ? Number(rAttr[1]) - 1 : rows.length;
    if (r >= XLSX_MAX_ROWS + 50)
      throw new XlsxReadError(`Qatorlar juda ko‘p (≤ ${String(XLSX_MAX_ROWS)})`);
    const row: string[] = [];
    for (const cm of (rm[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1] ?? '';
      const body = cm[2] ?? '';
      const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
      const c = ref ? colIndex(ref) : row.length;
      const t = /\bt="(\w+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value = '';
      if (t === 's') value = shared[Number(v)] ?? '';
      else if (t === 'inlineStr') value = text(body);
      else if (t === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
      else if (v !== undefined) value = unescape(v);
      while (row.length < c) row.push('');
      row[c] = value.trim();
    }
    while (rows.length < r) rows.push([]);
    rows[r] = row;
  }
  return rows;
}
