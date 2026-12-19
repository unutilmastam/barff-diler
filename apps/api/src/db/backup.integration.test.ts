import { eq } from 'drizzle-orm';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { backupDatabase, listBackups, restoreDatabase, rotateBackups } from './backup';
import { createDatabase, type Database } from './client';
import { runMigrations } from './migrate';
import * as s from './schema';
import { seed } from './seed';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Zaxira nusxa: backup → o‘zgartirish → restore (B20, MySQL)', () => {
  let database: Database;
  const dir = mkdtempSync(join(tmpdir(), 'barff-backup-'));

  const snapshot = async () => {
    const shops = await database.db.select().from(s.shops).orderBy(s.shops.id);
    const users = await database.db.select().from(s.users).orderBy(s.users.id);
    const settings = await database.db.select().from(s.settings).orderBy(s.settings.key);
    const subs = await database.db.select().from(s.subscription);
    return { shops, users, settings, subs };
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
  });

  afterAll(async () => {
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  it('nusxa tiklangach ma’lumot aynan bir xil (sana, JSON, BIGINT, unicode)', async () => {
    // Qiyin qiymatlar: yangi qator, qo'shtirnoq, emoji, katta pul.
    await database.db
      .update(s.shops)
      .set({
        landmark: 'MOCK qator1\nqator2 \'qo‘shtirnoq\' "x" \\ 🍎',
        creditLimit: 9_007_199_254,
      })
      .where(eq(s.shops.id, 1));
    const before = await snapshot();

    const r = await backupDatabase(url ?? '', dir, { now: new Date('2026-12-10T21:00:00Z') });
    expect(r.file.endsWith('barff-20261210-210000.sql.gz')).toBe(true);
    expect(r.tables).toBeGreaterThan(20);
    expect(r.rows).toBeGreaterThan(10);

    await database.db.delete(s.shops).where(eq(s.shops.id, 2));
    await database.db.update(s.users).set({ fullName: 'BUZILDI' });
    await database.db.insert(s.settings).values({ key: 'b20_test_key', value: { a: 1 } });

    const res = await restoreDatabase(url ?? '', r.file);
    expect(res.statements).toBeGreaterThan(r.tables * 2);
    expect(await snapshot()).toEqual(before);
  });

  it('B94: bir soniyada ikki zaxira — ustiga yozilmaydi', async () => {
    const own = mkdtempSync(join(tmpdir(), 'barff-same-'));
    const now = new Date('2026-12-11T10:00:00Z');
    const a = await backupDatabase(url ?? '', own, { now });
    const b = await backupDatabase(url ?? '', own, { now });
    expect(a.file.endsWith('barff-20261211-100000.sql.gz')).toBe(true);
    expect(b.file.endsWith('barff-20261211-100001.sql.gz')).toBe(true);
    expect(listBackups(own)).toHaveLength(2);
  });

  it('eski zaxiralar aylanadi: eng yangi N tasi qoladi', () => {
    const rot = mkdtempSync(join(tmpdir(), 'barff-rot-'));
    for (const d of ['20261201', '20261202', '20261203', '20261204']) {
      writeFileSync(join(rot, `barff-${d}-000000.sql.gz`), '');
    }
    writeFileSync(join(rot, 'boshqa-fayl.txt'), '');
    expect(rotateBackups(rot, 2)).toEqual([
      'barff-20261202-000000.sql.gz',
      'barff-20261201-000000.sql.gz',
    ]);
    expect(listBackups(rot)).toEqual([
      'barff-20261204-000000.sql.gz',
      'barff-20261203-000000.sql.gz',
    ]);
  });

  it('begona yoki chala fayl tiklanmaydi', async () => {
    const alien = join(dir, 'alien.sql.gz');
    writeFileSync(alien, gzipSync('DROP TABLE users;\n'));
    await expect(restoreDatabase(url ?? '', alien)).rejects.toThrow(/zaxira fayli emas/);
    const cut = join(dir, 'cut.sql.gz');
    writeFileSync(cut, gzipSync('-- BARFF Diler zaxira nusxasi · x\nSET NAMES utf8mb4;\n'));
    await expect(restoreDatabase(url ?? '', cut)).rejects.toThrow(/oxirigacha/);
    expect((await database.db.select().from(s.users)).length).toBeGreaterThan(0);
  });
});
