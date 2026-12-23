import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { accountRss, dirSize, parseQuota, resetSystemCache, vendorSystem } from './system';

describe('B99: hosting resurslari', () => {
  it('quota chiqishi: KB → bayt, fayllar soni va chegarasi', () => {
    const out = `Disk quotas for user barff (uid 1001):
     Filesystem  blocks   quota   limit   grace   files   quota   limit   grace
      /dev/sda1  524288  10485760 10485760          12345  200000  200000
`;
    expect(parseQuota(out)).toEqual({
      usedBytes: 524288 * 1024,
      totalBytes: 10485760 * 1024,
      source: 'quota',
      files: { used: 12345, limit: 200000 },
    });
  });

  it('cheksiz kvota (0) — umumiy hajm null; chegaradan oshgan (*) ham o‘qiladi', () => {
    const out = '  /dev/vda1  2048*  0  0  7days  10  0  0\n';
    const q = parseQuota(out);
    expect(q?.usedBytes).toBe(2048 * 1024);
    expect(q?.totalBytes).toBeNull();
    expect(q?.files).toEqual({ used: 10, limit: null });
  });

  it('quota yo‘q yoki boshqa matn — null', () => {
    expect(parseQuota('')).toBeNull();
    expect(parseQuota('quota: command not found')).toBeNull();
  });

  it('papka hajmi: ichki papkalar bilan; yo‘q papka — null', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'b99-'));
    try {
      writeFileSync(join(dir, 'a.bin'), Buffer.alloc(1000));
      mkdirSync(join(dir, 'sub'));
      writeFileSync(join(dir, 'sub', 'b.bin'), Buffer.alloc(500));
      expect(await dirSize(dir)).toBe(1500);
      expect(await dirSize(dir, 1)).toBeNull();
      expect(await dirSize(join(dir, 'missing'))).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('B111: RAM chegarasi .env dan — hisob jarayonlari, "hisob chegarasi"', async () => {
    expect(await accountRss()).toBeGreaterThan(0);
    resetSystemCache();
    const dir = mkdtempSync(join(tmpdir(), 'barff-ram-'));
    const sys = await vendorSystem(null, {
      uploadDir: dir,
      backupDir: dir,
      diskLimitMb: 1024,
      ramLimitMb: 1024,
    });
    resetSystemCache();
    rmSync(dir, { recursive: true, force: true });
    expect(sys.disk.totalBytes).toBe(1024 * 1024 * 1024);
    if (sys.memory.source === 'cgroup') {
      expect(sys.memory.totalBytes).toBeLessThanOrEqual(1024 * 1024 * 1024 * 1024);
      expect(sys.memory.usedBytes).toBeGreaterThan(0);
    }
    expect(sys.memory.source).toBe('cgroup');
  });
});
