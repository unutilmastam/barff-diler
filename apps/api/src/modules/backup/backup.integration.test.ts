import {
  authTokenResponseSchema,
  backupCreateResultSchema,
  backupListSchema,
  backupRestoreResultSchema,
  backupUploadResultSchema,
} from '@barff/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_STAFF } from '../../db/seed-data';
import { backupDatabase, listBackups } from '../../db/backup';
import { autoBackupIfDue, pruneBackups, resetBackupStateForTests } from './service';

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const ADMIN = phone('admin');
const MANAGER = phone('manager');

describe.skipIf(!url)('B94: zaxira nusxalar — olish, yuklab olish, qaytarish, tiklash', () => {
  let database: Database;
  let app: FastifyInstance;
  const dir = mkdtempSync(join(tmpdir(), 'barff-b94-backups-'));
  const uploads = mkdtempSync(join(tmpdir(), 'barff-b94-uploads-'));
  const tokens = new Map<string, string>();

  const token = async (p: string) => {
    const cached = tokens.get(p);
    if (cached) return cached;
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone: p, password: DEFAULT_SEED_PASSWORD },
    });
    const t = authTokenResponseSchema.parse(res.json()).accessToken;
    tokens.set(p, t);
    return t;
  };
  const as = async (p: string, method: 'GET' | 'POST', path: string, payload?: unknown) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${await token(p)}` },
      ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
    });
  const list = async () =>
    backupListSchema.parse((await as(ADMIN, 'GET', '/admin/backups')).json());

  beforeAll(async () => {
    resetBackupStateForTests();
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', DATABASE_URL: url, BACKUP_DIR: dir, UPLOAD_DIR: uploads }),
      database,
      logger: false,
    });
    await app.ready();
  });

  afterAll(async () => {
    await seed(database, { reset: true, log: () => undefined });
    await app.close();
    rmSync(dir, { recursive: true, force: true });
    rmSync(uploads, { recursive: true, force: true });
  });

  it('faqat ADMIN; olish → ro‘yxat → yuklab olish → buzib tiklash (baza + rasm)', async () => {
    expect((await as(MANAGER, 'GET', '/admin/backups')).statusCode).toBe(403);
    expect((await as(MANAGER, 'POST', '/admin/backups')).statusCode).toBe(403);
    expect((await list()).items).toHaveLength(0);

    mkdirSync(join(uploads, 'proofs'), { recursive: true });
    const photo = join(uploads, 'proofs', 'B94-rasm.webp');
    writeFileSync(photo, Buffer.from([1, 2, 3, 250, 0, 9]));
    const [shop] = await database.db.select().from(s.shops).orderBy(s.shops.id).limit(1);
    if (!shop) throw new Error('seed');

    const created = await as(ADMIN, 'POST', '/admin/backups');
    expect(created.statusCode, created.body).toBe(201);
    const b = backupCreateResultSchema.parse(created.json());
    expect(b.name).toMatch(/^barff-\d{8}-\d{6}\.sql\.gz$/);
    expect(b.files).toBe(1);
    expect((await list()).items.map((x) => x.name)).toEqual([b.name]);

    const dl = await as(ADMIN, 'GET', `/admin/backups/${b.name}`);
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-type']).toBe('application/gzip');
    expect(gunzipSync(dl.rawPayload).toString('utf8')).toMatch(/^-- BARFF Diler zaxira nusxasi/);
    // Papkadan tashqariga chiqib bo'lmaydi.
    expect((await as(ADMIN, 'GET', '/admin/backups/..%2F..%2Fetc%2Fpasswd')).statusCode).toBe(404);
    expect((await as(ADMIN, 'GET', '/admin/backups/barff-20200101-000000.sql.gz')).statusCode).toBe(
      404,
    );

    // "Ma'lumot yo'qoldi": magazin nomi buzildi, rasm o'chdi.
    await database.db.update(s.shops).set({ name: 'YO‘QOLDI' }).where(eq(s.shops.id, shop.id));
    rmSync(photo);

    const path = `/admin/backups/${b.name}/restore`;
    expect((await as(ADMIN, 'POST', path, { confirm: 'ha', password: 'x' })).statusCode).toBe(400);
    const bad = await as(ADMIN, 'POST', path, { confirm: 'TIKLASH', password: 'noto‘g‘ri' });
    expect(bad.statusCode).toBe(400);
    expect(bad.body).toMatch(/Parol/);
    expect(
      (await as(MANAGER, 'POST', path, { confirm: 'TIKLASH', password: DEFAULT_SEED_PASSWORD }))
        .statusCode,
    ).toBe(403);

    const res = await as(ADMIN, 'POST', path, {
      confirm: 'TIKLASH',
      password: DEFAULT_SEED_PASSWORD,
    });
    expect(res.statusCode, res.body).toBe(200);
    const r = backupRestoreResultSchema.parse(res.json());
    expect(r.files).toBe(1);
    expect(r.safetyBackup).not.toBe(b.name);
    const [after] = await database.db.select().from(s.shops).where(eq(s.shops.id, shop.id));
    expect(after?.name).toBe(shop.name);
    expect(readFileSync(photo)).toEqual(Buffer.from([1, 2, 3, 250, 0, 9]));
    // Tiklashdan oldingi holat ham saqlangan (YO'QOLDI nomi bilan) — ro'yxatda ikkalasi.
    const names = (await list()).items.map((x) => x.name);
    expect(names).toContain(r.safetyBackup);
    expect(names).toContain(b.name);
    const logs = await database.db
      .select({ action: s.auditLogs.action })
      .from(s.auditLogs)
      .where(eq(s.auditLogs.action, 'backup.restore'));
    expect(logs).toHaveLength(1);
  });

  it('kompyuterdagi faylni qaytarish: tekshiriladi; begona/chala fayl qabul qilinmaydi', async () => {
    const first = (await list()).items.at(-1);
    if (!first) throw new Error('zaxira yo‘q');
    const dl = await as(ADMIN, 'GET', `/admin/backups/${first.name}`);
    const send = async (body: Buffer) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/admin/backups/upload',
        headers: {
          authorization: `Bearer ${await token(ADMIN)}`,
          'content-type': 'application/gzip',
        },
        payload: body,
      });

    const ok = await send(dl.rawPayload);
    expect(ok.statusCode, ok.body).toBe(201);
    const u = backupUploadResultSchema.parse(ok.json());
    expect(u.tables).toBeGreaterThan(20);
    expect(u.takenAt).toMatch(/^\d{4}-/);
    expect(existsSync(join(dir, u.name))).toBe(true);

    expect((await send(gzipSync('DROP TABLE users;\n'))).statusCode).toBe(400);
    const cut = gunzipSync(dl.rawPayload).toString('utf8').split('\n').slice(0, 20).join('\n');
    const cutRes = await send(gzipSync(cut));
    expect(cutRes.statusCode).toBe(400);
    expect(cutRes.body).toMatch(/oxirigacha/);
    expect((await send(Buffer.from('salom'))).statusCode).toBe(400);
    // Yaroqsiz fayllar papkada qolmaydi.
    expect((await list()).items.every((x) => x.bytes > 1000)).toBe(true);
  });

  it('B104: kunlik avtomatik — faqat tunda, uzilgan urinish qaytalanmaydi, 2 kundan eskisi o‘chadi', async () => {
    const cfg = { databaseUrl: url ?? '', dir, uploadDir: uploads, keep: 2 };
    expect(await autoBackupIfDue(cfg)).toBeNull();
    const base = Date.now() + 25 * 3_600_000;
    // Toshkent 03:00 = 22:00 UTC; kunduz 12:00 = 07:00 UTC.
    const at = (utcHour: number) => {
      const d = new Date(base);
      d.setUTCHours(utcHour, 0, 0, 0);
      if (d.getTime() < base) d.setUTCDate(d.getUTCDate() + 1);
      return d;
    };
    expect(await autoBackupIfDue(cfg, at(7))).toBeNull();
    const night = at(22);
    const r = await autoBackupIfDue(cfg, night);
    expect(r?.name).toBeTruthy();
    // Zaxira uzilib qoldi (fayl yo'q) — 3 soat ichida qayta urinilmaydi.
    rmSync(join(dir, r?.name ?? ''), { force: true });
    expect(await autoBackupIfDue(cfg, new Date(night.getTime() + 60_000))).toBeNull();

    // Eski zaxiralar va chala `.part` fayl: 2 kundan keyin — faqat eng yangisi qoladi.
    writeFileSync(join(dir, 'barff-x.part'), 'chala');
    utimesSync(join(dir, 'barff-x.part'), new Date(0), new Date(0));
    await backupDatabase(url ?? '', dir, {
      keep: 99,
      now: new Date(Date.now() - 3 * 24 * 3_600_000),
    });
    const before = listBackups(dir);
    expect(before.length).toBeGreaterThan(1);
    const removed = pruneBackups(dir);
    expect(listBackups(dir)).toEqual(before.slice(0, -1));
    expect(pruneBackups(dir, new Date(Date.now() + 49 * 3_600_000)).length).toBe(before.length - 2);
    expect(listBackups(dir)).toEqual([before[0]]);
    expect(removed).toContain('barff-x.part');
    expect(existsSync(join(dir, 'barff-x.part'))).toBe(false);
  });
});
