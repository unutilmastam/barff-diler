/**
 * B94: zaxira nusxalar — server har kuni o'zi oladi (baza + rasmlar), admin ro'yxatni ko'radi,
 * yuklab oladi, kompyuterdan faylni qaytaradi va tiklaydi.
 *
 * Ehtiyot choralari:
 * - bir vaqtda faqat bitta ish (zaxira yoki tiklash);
 * - tiklashdan oldin fayl to'liq tekshiriladi (bazaga tegmasdan), so'ng JORIY holat alohida
 *   zaxiraga olinadi — xato fayl tanlansa ham shu bilan qaytarish mumkin;
 * - tiklash paytida boshqa so'rovlar 503 oladi (yarim holatdagi bazaga yozilmaydi);
 * - fayl nomi faqat `barff-YYYYMMDD-HHMMSS.sql.gz` — papkadan tashqariga chiqib bo'lmaydi.
 */
import {
  createWriteStream,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  BACKUP_AUTO_HOURS,
  BACKUP_UPLOAD_MAX_BYTES,
  type BackupCreateResult,
  type BackupItem,
  type BackupList,
  type BackupRestoreResult,
  type BackupUploadResult,
} from '@barff/shared';
import {
  BACKUP_NAME_RE,
  BackupFileError,
  backupDatabase,
  listBackups,
  restoreDatabase,
  verifyBackup,
} from '../../db/backup';
import type { Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { ulid } from '../../lib/ulid';
import type { AuthContext } from '../../plugins/auth';

export interface BackupConfig {
  databaseUrl: string;
  dir: string;
  uploadDir?: string;
  keep: number;
}

type Busy = 'backup' | 'restore';
let busy: Busy | null = null;

/** Tiklash ketyapti — API boshqa so'rovlarni qabul qilmaydi. */
export function isRestoring(): boolean {
  return busy === 'restore';
}

/** Faqat testlar uchun. */
export function resetBackupStateForTests(): void {
  busy = null;
}

async function exclusive<T>(kind: Busy, fn: () => Promise<T>): Promise<T> {
  if (busy) {
    throw AppError.conflict(
      busy === 'restore' ? 'Hozir tiklanmoqda — kuting' : 'Hozir zaxira olinmoqda — kuting',
    );
  }
  busy = kind;
  try {
    return await fn();
  } finally {
    busy = null;
  }
}

/** `barff-20261219-220000.sql.gz` → `2026-12-19T22:00:00.000Z`. */
export function backupTime(name: string): string {
  const m = /^barff-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(name);
  if (!m) return new Date(0).toISOString();
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.000Z`;
}

function item(dir: string, name: string): BackupItem | null {
  try {
    return { name, bytes: statSync(join(dir, name)).size, createdAt: backupTime(name) };
  } catch {
    return null;
  }
}

/** Fayl nomini tekshirib, to'liq yo'lini beradi (yo'q bo'lsa 404). */
export function backupPath(dir: string, name: string): string {
  if (!BACKUP_NAME_RE.test(name) || !listBackups(dir).includes(name)) {
    throw AppError.notFound('Zaxira topilmadi');
  }
  return join(dir, name);
}

export function listItems(cfg: Pick<BackupConfig, 'dir' | 'keep'>, now = new Date()): BackupList {
  const items = listBackups(cfg.dir)
    .map((n) => item(cfg.dir, n))
    .filter((x): x is BackupItem => x !== null);
  const newest = items[0];
  const due = newest ? Date.parse(newest.createdAt) + (BACKUP_AUTO_HOURS - 1) * 3_600_000 : 0;
  const next = nextNight(new Date(Math.max(due, now.getTime())));
  return {
    items,
    keep: cfg.keep,
    nextAutoAt: next.toISOString(),
    busy,
  };
}

async function audit(
  database: Database,
  auth: AuthContext | null,
  ip: string,
  action: string,
  after: unknown,
) {
  await database.db.insert(s.auditLogs).values({
    userId: auth?.userId ?? null,
    action,
    entity: 'backup',
    entityId: action,
    before: null,
    after,
    ip: ip.slice(0, 45),
  });
}

async function take(cfg: BackupConfig, keep: number): Promise<BackupCreateResult> {
  const r = await backupDatabase(cfg.databaseUrl, cfg.dir, {
    keep,
    ...(cfg.uploadDir ? { uploadDir: cfg.uploadDir } : {}),
  });
  const name = basename(r.file);
  pruneBackups(cfg.dir);
  return {
    name,
    bytes: r.bytes,
    createdAt: backupTime(name),
    tables: r.tables,
    rows: r.rows,
    files: r.files,
  };
}

/** "Hozir zaxira olish" tugmasi. */
export async function createBackup(
  database: Database,
  cfg: BackupConfig,
  auth: AuthContext,
  ip: string,
): Promise<BackupCreateResult> {
  const r = await exclusive('backup', () => take(cfg, cfg.keep));
  await audit(database, auth, ip, 'backup.create', { name: r.name, bytes: r.bytes });
  return r;
}

/** B104: zaxiralar 2 kun saqlanadi (eng yangisi har doim qoladi). */
export const BACKUP_MAX_AGE_MS = 48 * 3_600_000;
/** B104: avtomatik zaxira faqat tunda (Toshkent 01:00–06:59) — ish vaqtida server yuklanmaydi. */
export const BACKUP_NIGHT_HOURS: readonly [number, number] = [1, 6];
/** B104: urinish uzilib qolsa (jarayon o'chirildi) — har daqiqa qaytalanmasin. */
const ATTEMPT_GAP_MS = 3 * 3_600_000;
const ATTEMPT_FILE = '.auto-attempt';

function tashkentHour(now: Date): number {
  return (now.getUTCHours() + 5) % 24;
}

/** Shu vaqtdan keyingi birinchi "tun oynasi" lahzasi (Toshkent 01:00 = 20:00 UTC). */
function nextNight(from: Date): Date {
  const h = tashkentHour(from);
  if (h >= BACKUP_NIGHT_HOURS[0] && h <= BACKUP_NIGHT_HOURS[1]) return from;
  const d = new Date(from);
  d.setUTCHours(BACKUP_NIGHT_HOURS[0] + 19, 0, 0, 0);
  if (d <= from) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

/** 2 kundan eski zaxiralar va uzilib qolgan `.part` fayllar o'chiriladi. */
export function pruneBackups(dir: string, now = new Date()): string[] {
  const removed: string[] = [];
  const names = listBackups(dir);
  for (const n of names.slice(1)) {
    const at = Date.parse(backupTime(n));
    if (Number.isFinite(at) && now.getTime() - at > BACKUP_MAX_AGE_MS) {
      rmSync(join(dir, n), { force: true });
      removed.push(n);
    }
  }
  let all: string[];
  try {
    all = readdirSync(dir);
  } catch {
    return removed;
  }
  for (const n of all.filter((x) => x.endsWith('.part'))) {
    try {
      if (now.getTime() - statSync(join(dir, n)).mtimeMs > 3_600_000) {
        rmSync(join(dir, n), { force: true });
        removed.push(n);
      }
    } catch {
      // o'chirilgan bo'lishi mumkin
    }
  }
  return removed;
}

/**
 * Har kuni avtomatik (B104): faqat tunda, eng yangi zaxira 23 soatdan eski bo'lsa.
 * Uzilgan urinishdan keyin 3 soat kutiladi (har daqiqalik cron uni qayta-qayta boshlamasin).
 */
export async function autoBackupIfDue(
  cfg: BackupConfig,
  now = new Date(),
): Promise<BackupCreateResult | null> {
  if (busy) return null;
  pruneBackups(cfg.dir, now);
  const [from, to] = BACKUP_NIGHT_HOURS;
  const h = tashkentHour(now);
  if (h < from || h > to) return null;
  const newest = listBackups(cfg.dir)[0];
  const ageMs = newest ? now.getTime() - Date.parse(backupTime(newest)) : Infinity;
  if (ageMs < (BACKUP_AUTO_HOURS - 1) * 3_600_000) return null;
  const marker = join(cfg.dir, ATTEMPT_FILE);
  let last = Number.NaN;
  try {
    last = Date.parse(readFileSync(marker, 'utf8').trim());
  } catch {
    // birinchi urinish
  }
  if (Math.abs(now.getTime() - last) < ATTEMPT_GAP_MS) return null;
  mkdirSync(cfg.dir, { recursive: true, mode: 0o700 });
  writeFileSync(marker, now.toISOString(), { mode: 0o600 });
  return exclusive('backup', () => take(cfg, cfg.keep));
}

/** Zaxiradan tiklash: tekshiruv → joriy holat zaxirasi → tiklash → migratsiya. */
export async function restoreBackup(
  database: Database,
  cfg: BackupConfig,
  name: string,
  auth: AuthContext,
  ip: string,
): Promise<BackupRestoreResult> {
  const file = backupPath(cfg.dir, name);
  try {
    await verifyBackup(file);
  } catch (e) {
    if (e instanceof BackupFileError) throw AppError.badRequest(e.message);
    throw e;
  }
  const out = await exclusive('restore', async () => {
    // Joriy holat — aylanishda o'chib ketmasin (keep cheksiz).
    const safety = await take(cfg, Number.MAX_SAFE_INTEGER);
    const r = await restoreDatabase(cfg.databaseUrl, file, {
      ...(cfg.uploadDir ? { uploadDir: cfg.uploadDir } : {}),
    });
    // Eski versiyadagi zaxira — yangi jadvallar/ustunlar qo'shiladi.
    await runMigrations(database, () => undefined);
    return { restored: name, safetyBackup: safety.name, statements: r.statements, files: r.files };
  });
  // Audit tiklangan bazaga yoziladi (avvalgisi zaxira bilan almashgan).
  await audit(database, auth, ip, 'backup.restore', {
    name,
    safetyBackup: out.safetyBackup,
  }).catch(() => undefined);
  return out;
}

/** Kompyuterdagi zaxira faylini serverga qaytarish (tiklash alohida tugma bilan). */
export async function saveUpload(
  database: Database,
  cfg: BackupConfig,
  body: Readable,
  auth: AuthContext,
  ip: string,
  now = new Date(),
): Promise<BackupUploadResult> {
  const tmp = join(cfg.dir, `.upload-${ulid()}.part`);
  let size = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      size += chunk.length;
      if (size > BACKUP_UPLOAD_MAX_BYTES) cb(new BackupFileError('Fayl juda katta'));
      else cb(null, chunk);
    },
  });
  try {
    // Papka backupDatabase bilan bir xil huquqda.
    mkdirSync(cfg.dir, { recursive: true, mode: 0o700 });
    await pipeline(body, limit, createWriteStream(tmp, { mode: 0o600 }));
    if (size === 0) throw new BackupFileError('Fayl bo‘sh');
    const check = await verifyBackup(tmp);
    // Nom — yuklangan vaqt (ro'yxatda eng yuqorida), band bo'lsa keyingi soniya.
    let t = now.getTime();
    let name = stampName(new Date(t));
    while (listBackups(cfg.dir).includes(name)) {
      t += 1000;
      name = stampName(new Date(t));
    }
    renameSync(tmp, join(cfg.dir, name));
    await audit(database, auth, ip, 'backup.upload', { name, bytes: size });
    return {
      name,
      bytes: size,
      createdAt: backupTime(name),
      takenAt: check.createdAt,
      tables: check.tables,
      files: check.files,
    };
  } catch (e) {
    if (e instanceof BackupFileError) throw AppError.badRequest(e.message);
    throw e;
  } finally {
    rmSync(tmp, { force: true });
  }
}

function stampName(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `barff-${String(d.getUTCFullYear())}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}.sql.gz`;
}
