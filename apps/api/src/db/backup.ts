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
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { createGunzip, createGzip } from 'node:zlib';
import mysql, { type Connection, type RowDataPacket } from 'mysql2/promise';

export const BACKUP_PREFIX = 'barff-';
export const BACKUP_SUFFIX = '.sql.gz';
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
  bytes: number;
  removed: string[];
}

/** Bazani `dir` ga yozadi va eng yangi `keep` tasidan eskilarini o'chiradi. */
export async function backupDatabase(
  url: string,
  dir: string,
  opts: { keep?: number; now?: Date } = {},
): Promise<BackupResult> {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, `${BACKUP_PREFIX}${stamp(opts.now ?? new Date())}${BACKUP_SUFFIX}`);
  const tmp = `${file}.part`;
  const gzip = createGzip({ level: 9 });
  const out = createWriteStream(tmp, { mode: 0o600 });
  gzip.pipe(out);
  const write = async (line: string) => {
    if (!gzip.write(`${line}\n`)) await once(gzip, 'drain');
  };

  const conn = await connect(url);
  let rowsTotal = 0;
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
      }
    }
    await write('SET FOREIGN_KEY_CHECKS = 1;');
    await write('-- tugadi');
    await conn.query('COMMIT');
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

  const removed = rotateBackups(dir, opts.keep ?? 14);
  return { file, tables: list.length, rows: rowsTotal, bytes: statSync(file).size, removed };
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

/** Zaxiradan tiklash: fayldagi buyruqlarni ketma-ket bajaradi (jadvallar qayta yaratiladi). */
export async function restoreDatabase(url: string, file: string): Promise<{ statements: number }> {
  const conn = await connect(url);
  let statements = 0;
  let header = false;
  let complete = false;
  try {
    const lines = createInterface({
      input: createReadStream(file).pipe(createGunzip()),
      crlfDelay: Infinity,
    });
    for await (const line of lines) {
      if (!header) {
        if (!line.startsWith('-- BARFF Diler zaxira nusxasi')) {
          throw new Error('Bu BARFF zaxira fayli emas');
        }
        header = true;
        continue;
      }
      if (line === '-- tugadi') complete = true;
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
  return { statements };
}
