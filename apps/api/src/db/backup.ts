/**
 * Zaxira nusxa (B20, docs/ZAXIRA.md): butun baza → `barff-YYYYMMDD-HHMMSS.sql.gz`.
 * Sof JS (mysql2 + zlib) — cPanel'da `mysqldump` bo'lmasligi mumkin, native modul yo'q.
 *
 * Format: har bir SQL buyruq — bitta qator, `;` bilan tugaydi (satr ichidagi yangi qatorlar
 * escape qilingan). Shu sababli tiklash faylni qatorma-qator o'qiydi, xotiraga to'liq yuklamaydi.
 */
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { createGunzip, createGzip } from 'node:zlib';
import mysql, { type Connection, type RowDataPacket } from 'mysql2/promise';

export const BACKUP_PREFIX = 'barff-';
export const BACKUP_SUFFIX = '.sql.gz';
/** Zaxira fayl nomi (yo'l emas): faqat shu ko'rinish qabul qilinadi. */
export const BACKUP_NAME_RE = /^barff-\d{8}-\d{6}\.sql\.gz$/;
/** B94: zaxira ichidagi rasm fayli: `-- fayl <nisbiy yo'l> <base64>`. */
const FILE_LINE = '-- fayl ';
/** Rasm papkasidagi nisbiy yo'l: harf/raqam/._- , 4 darajagacha, `..` yo'q. */
const FILE_PATH_RE = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*){0,3}$/;
/** Bitta rasm fayli ≤ 20 MB (kattasi zaxiraga kirmaydi — bu rasm emas). */
const FILE_MAX_BYTES = 20 * 1024 * 1024;

/** Rasm papkasidagi barcha fayllar (nisbiy yo'l, `/` bilan). */
function walkUploads(root: string, rel = '', depth = 0): string[] {
  if (depth > 3) return [];
  let names: string[];
  try {
    names = readdirSync(join(root, rel)).sort();
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const n of names) {
    const r = rel ? `${rel}/${n}` : n;
    let st;
    try {
      st = statSync(join(root, r));
    } catch {
      continue;
    }
    if (st.isDirectory()) out.push(...walkUploads(root, r, depth + 1));
    else if (
      st.isFile() &&
      st.size <= FILE_MAX_BYTES &&
      FILE_PATH_RE.test(r) &&
      !n.endsWith('.part')
    ) {
      out.push(r);
    }
  }
  return out;
}
/** Bitta INSERT taxminan shu hajmgacha (max_allowed_packet cPanel'da kichik bo'lishi mumkin). */
const INSERT_BYTES = 512 * 1024;
const PAGE = 1000;

/** Zaxira uchun alohida ulanish: sana/BIGINT/JSON — o'zgarishsiz matn ko'rinishida. */
async function connect(url: string): Promise<Connection> {
  const conn = await mysql.createConnection({
    uri: url,
    timezone: 'Z',
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    charset: 'utf8mb4_unicode_ci',
    typeCast: (field, next) => (field.type === 'JSON' ? field.string('utf8') : next()),
  });
  await conn.query("SET time_zone = '+00:00'");
  return conn;
}

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getUTCFullYear())}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

async function tables(conn: Connection): Promise<string[]> {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME",
  );
  return rows.map((r) => String(r.name));
}

export interface BackupResult {
  file: string;
  tables: number;
  rows: number;
  /** B94: zaxiraga kirgan rasm fayllari soni. */
  files: number;
  bytes: number;
  removed: string[];
}

/** Bazani `dir` ga yozadi va eng yangi `keep` tasidan eskilarini o'chiradi. */
export async function backupDatabase(
  url: string,
  dir: string,
  opts: { keep?: number; now?: Date; uploadDir?: string } = {},
): Promise<BackupResult> {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // B94: bir soniyada ikki zaxira (masalan, tiklash oldidan joriy holat) bir-birining ustiga
  // yozilmasin — nom band bo'lsa keyingi soniya olinadi.
  let at = (opts.now ?? new Date()).getTime();
  const nameAt = (ms: number) =>
    join(dir, `${BACKUP_PREFIX}${stamp(new Date(ms))}${BACKUP_SUFFIX}`);
  while (existsSync(nameAt(at)) || existsSync(`${nameAt(at)}.part`)) at += 1000;
  const file = nameAt(at);
  const tmp = `${file}.part`;
  // B104: 6 — 9 dan bir necha baravar tez (CPU), hajm deyarli bir xil.
  const gzip = createGzip({ level: 6 });
  const out = createWriteStream(tmp, { mode: 0o600 });
  gzip.pipe(out);
  const write = async (line: string) => {
    if (!gzip.write(`${line}\n`)) await once(gzip, 'drain');
  };

  const conn = await connect(url);
  let rowsTotal = 0;
  let filesTotal = 0;
  let list: string[];
  try {
    // Bir lahzadagi izchil nusxa (InnoDB).
    await conn.query('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    list = await tables(conn);
    await write(
      `-- BARFF Diler zaxira nusxasi · ${new Date().toISOString()} · ${String(list.length)} jadval`,
    );
    await write('SET NAMES utf8mb4;');
    await write("SET time_zone = '+00:00';");
    await write('SET FOREIGN_KEY_CHECKS = 0;');
    for (const table of list) {
      const id = conn.escapeId(table);
      const [[create]] = await conn.query<RowDataPacket[]>(`SHOW CREATE TABLE ${id}`);
      const ddl = String(create?.['Create Table'] ?? '').replace(/\s*\n\s*/g, ' ');
      await write(`DROP TABLE IF EXISTS ${id};`);
      await write(`${ddl};`);
      let offset = 0;
      for (;;) {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM ${id} LIMIT ${String(PAGE)} OFFSET ${String(offset)}`,
        );
        if (rows.length === 0) break;
        const cols = Object.keys(rows[0] ?? {}).map((c) => conn.escapeId(c));
        const head = `INSERT INTO ${id} (${cols.join(', ')}) VALUES `;
        let values: string[] = [];
        let size = 0;
        for (const row of rows) {
          const v = `(${Object.values(row)
            .map((x) => conn.escape(x))
            .join(', ')})`;
          values.push(v);
          size += v.length;
          if (size >= INSERT_BYTES) {
            await write(`${head}${values.join(', ')};`);
            values = [];
            size = 0;
          }
        }
        if (values.length > 0) await write(`${head}${values.join(', ')};`);
        rowsTotal += rows.length;
        offset += rows.length;
        if (rows.length < PAGE) break;
        // B104: boshqa so'rovlar navbat kutib qolmasin.
        await new Promise<void>((r) => setImmediate(r));
      }
    }
    await write('SET FOREIGN_KEY_CHECKS = 1;');
    await conn.query('COMMIT');
    // B94: rasmlar (mahsulot, magazin, xodim, yetkazish rasmi, imzo) — "-- tugadi" dan oldin,
    // shunda chala yozilgan fayl baribir "buzilgan" deb aniqlanadi.
    if (opts.uploadDir) {
      for (const rel of walkUploads(opts.uploadDir)) {
        let data: Buffer;
        try {
          data = await readFile(join(opts.uploadDir, rel));
        } catch {
          continue;
        }
        await write(`${FILE_LINE}${rel} ${data.toString('base64')}`);
        filesTotal += 1;
      }
    }
    await write('-- tugadi');
  } catch (err) {
    gzip.destroy();
    out.destroy();
    rmSync(tmp, { force: true });
    throw err;
  } finally {
    await conn.end();
  }
  gzip.end();
  await once(out, 'close');
  // Yarim yozilgan fayl hech qachon "tayyor" nom bilan qolmaydi.
  renameSync(tmp, file);

  const removed = rotateBackups(dir, opts.keep ?? 2);
  return {
    file,
    tables: list.length,
    rows: rowsTotal,
    files: filesTotal,
    bytes: statSync(file).size,
    removed,
  };
}

/** Eng yangi `keep` ta zaxiradan tashqarisini o'chiradi (faqat `barff-*.sql.gz`). */
export function rotateBackups(dir: string, keep: number): string[] {
  const files = listBackups(dir);
  const extra = files.slice(Math.max(1, keep));
  for (const f of extra) rmSync(join(dir, f), { force: true });
  return extra;
}

/** Zaxiralar — eng yangisi birinchi. */
export function listBackups(dir: string): string[] {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .filter((n) => n.startsWith(BACKUP_PREFIX) && n.endsWith(BACKUP_SUFFIX))
    .sort()
    .reverse();
}

export interface BackupCheck {
  /** Zaxira olingan vaqt (sarlavhadan, ISO) yoki `null`. */
  createdAt: string | null;
  tables: number;
  files: number;
}

const HEADER = '-- BARFF Diler zaxira nusxasi';

async function* backupLines(file: string): AsyncGenerator<string> {
  const lines = createInterface({
    input: createReadStream(file).pipe(createGunzip()),
    crlfDelay: Infinity,
  });
  for await (const line of lines) yield line;
}

/**
 * B94: zaxirani tekshirish — tiklashdan OLDIN, bazaga tegmasdan: sarlavha, oxiri ("-- tugadi"),
 * gzip butunligi. Begona yoki chala fayl — xato.
 */
export async function verifyBackup(file: string): Promise<BackupCheck> {
  let header: string | null = null;
  let complete = false;
  let tables = 0;
  let files = 0;
  try {
    for await (const line of backupLines(file)) {
      if (header === null) {
        if (!line.startsWith(HEADER)) throw new BackupFileError('Bu BARFF zaxira fayli emas');
        header = line;
        continue;
      }
      if (complete) continue;
      if (line === '-- tugadi') complete = true;
      else if (line.startsWith('CREATE TABLE')) tables += 1;
      else if (line.startsWith(FILE_LINE)) files += 1;
    }
  } catch (e) {
    if (e instanceof BackupFileError) throw e;
    throw new BackupFileError('Zaxira fayli buzilgan yoki BARFF zaxirasi emas');
  }
  if (header === null) throw new BackupFileError("Zaxira fayli bo'sh");
  if (!complete) throw new BackupFileError('Zaxira fayli oxirigacha yozilmagan (buzilgan)');
  if (tables === 0) throw new BackupFileError('Zaxirada jadval yo‘q');
  const at = /· (\d{4}-\d{2}-\d{2}T[\d:.]+Z) ·/.exec(header)?.[1] ?? null;
  return { createdAt: at, tables, files };
}

/** Zaxira fayli yaroqsiz (foydalanuvchiga ko'rsatiladigan xabar). */
export class BackupFileError extends Error {}

/**
 * Zaxiradan tiklash: fayldagi buyruqlarni ketma-ket bajaradi (jadvallar qayta yaratiladi).
 * B94: `uploadDir` berilsa — zaxiradagi rasmlar ham joyiga yoziladi (mavjudlari o'chirilmaydi).
 */
export async function restoreDatabase(
  url: string,
  file: string,
  opts: { uploadDir?: string } = {},
): Promise<{ statements: number; files: number }> {
  // Avval to'liq tekshiruv: buzilgan fayl bazaga umuman tegmaydi.
  await verifyBackup(file);
  const conn = await connect(url);
  let statements = 0;
  let files = 0;
  let header = false;
  let complete = false;
  const root = opts.uploadDir ? resolve(opts.uploadDir) : null;
  try {
    for await (const line of backupLines(file)) {
      if (!header) {
        if (!line.startsWith(HEADER)) throw new Error('Bu BARFF zaxira fayli emas');
        header = true;
        continue;
      }
      if (complete) continue;
      if (line === '-- tugadi') {
        complete = true;
        continue;
      }
      if (line.startsWith(FILE_LINE)) {
        if (!root) continue;
        const rest = line.slice(FILE_LINE.length);
        const gap = rest.indexOf(' ');
        const rel = gap > 0 ? rest.slice(0, gap) : '';
        if (!FILE_PATH_RE.test(rel)) continue;
        const target = resolve(root, rel);
        if (!target.startsWith(root + sep)) continue;
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, Buffer.from(rest.slice(gap + 1), 'base64'), { mode: 0o644 });
        files += 1;
        continue;
      }
      if (line === '' || line.startsWith('-- ')) continue;
      await conn.query(line);
      statements += 1;
    }
    if (!header) throw new Error("Zaxira fayli bo'sh");
    if (!complete) throw new Error('Zaxira fayli oxirigacha yozilmagan (buzilgan)');
  } finally {
    await conn.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => undefined);
    await conn.end();
  }
  return { statements, files };
}
