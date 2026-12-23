/**
 * B99: SMY Control — hosting resurslari (disk, xotira, protsessor). Faqat sof Node (CLAUDE.md §14):
 * `quota` buyrug'i (cPanel hisob kvotasi), cgroup fayllari (hisobning RAM chegarasi), `fs.statfs`.
 * Zavod ma'lumoti yo'q — faqat baytlar (CLAUDE.md §16).
 */
import type { VendorSystem } from '@barff/shared/vendor-system';
import { execFile } from 'node:child_process';
import { lstat, readFile, readdir, statfs } from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import type { Database } from '../../db/client';

export interface SystemOptions {
  uploadDir: string;
  backupDir: string;
  diskLimitMb: number | null;
  /** B111: hosting tarifidagi RAM chegarasi (`HOSTING_RAM_LIMIT_MB`) — cgroup ko'rinmasa. */
  ramLimitMb?: number | null;
}

/** `quota -w -v` chiqishi: "Filesystem blocks quota limit grace files quota limit grace" (KB). */
export function parseQuota(out: string): VendorSystem['disk'] | null {
  for (const line of out.split('\n')) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 4 || !parts[0]?.startsWith('/')) continue;
    const num = (v: string | undefined) => Number((v ?? '').replace('*', ''));
    const blocks = num(parts[1]);
    const soft = num(parts[2]);
    const hard = num(parts[3]);
    if (!Number.isFinite(blocks)) continue;
    const limitKb = hard > 0 ? hard : soft > 0 ? soft : 0;
    // grace ustuni bo'sh bo'lishi mumkin: fayllar sonini oxiridan o'qiymiz.
    const rest = parts.slice(4).filter((p) => /^\d+\*?$/.test(p));
    const filesUsed = rest.length >= 3 ? num(rest[rest.length - 3]) : NaN;
    const filesHard = rest.length >= 3 ? num(rest[rest.length - 1]) : NaN;
    const filesSoft = rest.length >= 3 ? num(rest[rest.length - 2]) : NaN;
    const fileLimit = filesHard > 0 ? filesHard : filesSoft > 0 ? filesSoft : 0;
    return {
      usedBytes: Math.round(blocks * 1024),
      totalBytes: limitKb > 0 ? Math.round(limitKb * 1024) : null,
      source: 'quota',
      files: Number.isFinite(filesUsed)
        ? { used: filesUsed, limit: fileLimit > 0 ? fileLimit : null }
        : null,
    };
  }
  return null;
}

function runQuota(): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      execFile('quota', ['-w', '-v'], { timeout: 3000, windowsHide: true }, (err, stdout) => {
        // quota chegaradan oshganda nol bo'lmagan kod bilan chiqadi — chiqish baribir to'g'ri.
        resolve(stdout ? stdout : err ? null : '');
      });
    } catch {
      resolve(null);
    }
  });
}

/** Papka hajmi (ramziy havolalarsiz), juda katta papkada to'xtaydi — `null`. */
export async function dirSize(
  dir: string,
  maxEntries = 200_000,
  maxMs = 8000,
): Promise<number | null> {
  const started = Date.now();
  let total = 0;
  let seen = 0;
  const stack = [dir];
  while (stack.length > 0) {
    const cur = stack.pop();
    if (cur === undefined) break;
    let entries;
    try {
      entries = await readdir(cur, { withFileTypes: true });
    } catch {
      if (cur === dir) return null;
      continue;
    }
    for (const e of entries) {
      if (++seen > maxEntries || Date.now() - started > maxMs) return null;
      const p = join(cur, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.isFile()) {
        try {
          total += (await lstat(p)).size;
        } catch {
          // o'chirilgan fayl
        }
      }
    }
  }
  return total;
}

const UNLIMITED = 2 ** 60;
async function readNum(path: string): Promise<number | null> {
  try {
    const v = (await readFile(path, 'utf8')).trim();
    if (v === 'max') return null;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 && n < UNLIMITED ? n : null;
  } catch {
    return null;
  }
}

/**
 * Shu hisob (uid) jarayonlarining jami RSS'i (`/proc/<pid>/status`). Shared hostingda (CloudLinux)
 * boshqa hisoblar jarayonlari ko'rinmaydi yoki uid bilan ajratiladi.
 */
export async function accountRss(uid = process.getuid?.() ?? -1): Promise<number | null> {
  try {
    let total = 0;
    for (const pid of await readdir('/proc')) {
      if (!/^\d+$/.test(pid)) continue;
      let text: string;
      try {
        text = await readFile(join('/proc', pid, 'status'), 'utf8');
      } catch {
        continue;
      }
      const owner = /^Uid:\s+(\d+)/m.exec(text)?.[1];
      if (owner !== String(uid)) continue;
      const kb = /^VmRSS:\s+(\d+) kB/m.exec(text)?.[1];
      if (kb) total += Number(kb) * 1024;
    }
    return total > 0 ? total : null;
  } catch {
    return null;
  }
}

/**
 * Hisobning RAM chegarasi (cgroup v2 / v1); ko'rinmasa — `.env` dagi tarif chegarasi va shu hisob
 * jarayonlari; u ham bo'lmasa — serverning umumiy xotirasi.
 */
async function memory(ramLimitMb: number | null = null): Promise<VendorSystem['memory']> {
  const appBytes = process.memoryUsage().rss;
  const total = os.totalmem();
  for (const [limitPath, usagePath] of [
    ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory.current'],
    ['/sys/fs/cgroup/memory/memory.limit_in_bytes', '/sys/fs/cgroup/memory/memory.usage_in_bytes'],
  ] as const) {
    const limit = await readNum(limitPath);
    const used = await readNum(usagePath);
    if (limit !== null && used !== null && limit < total) {
      return {
        usedBytes: Math.round(used),
        totalBytes: Math.round(limit),
        appBytes,
        source: 'cgroup',
      };
    }
  }
  if (ramLimitMb) {
    // `cgroup` — "hisob chegarasi" (sxema SMY bilan umumiy, yangi qiymat qo'shilmaydi).
    return {
      usedBytes: Math.round((await accountRss()) ?? appBytes),
      totalBytes: ramLimitMb * 1024 * 1024,
      appBytes,
      source: 'cgroup',
    };
  }
  return {
    usedBytes: Math.max(0, total - os.freemem()),
    totalBytes: total,
    appBytes,
    source: 'system',
  };
}

async function disk(opts: SystemOptions, home: string): Promise<VendorSystem['disk']> {
  const out = await runQuota();
  const q = out ? parseQuota(out) : null;
  if (q) {
    if (q.totalBytes === null && opts.diskLimitMb) q.totalBytes = opts.diskLimitMb * 1024 * 1024;
    return q;
  }
  if (opts.diskLimitMb) {
    const used = await dirSize(home, 400_000, 15_000);
    if (used !== null) {
      return {
        usedBytes: used,
        totalBytes: opts.diskLimitMb * 1024 * 1024,
        source: 'config',
        files: null,
      };
    }
  }
  try {
    const st = await statfs(home);
    const total = st.blocks * st.bsize;
    return {
      usedBytes: Math.max(0, total - st.bavail * st.bsize),
      totalBytes: total,
      source: 'filesystem',
      files: null,
    };
  } catch {
    return { usedBytes: 0, totalBytes: null, source: 'unknown', files: null };
  }
}

async function databaseBytes(database: Database | null): Promise<number | null> {
  if (!database) return null;
  try {
    const [rows] = await database.pool.query(
      'SELECT COALESCE(SUM(data_length + index_length), 0) AS n FROM information_schema.tables WHERE table_schema = DATABASE()',
    );
    const n = Array.isArray(rows) ? (rows[0] as { n?: unknown } | undefined)?.n : undefined;
    const v = Number(n);
    return Number.isFinite(v) ? Math.round(v) : null;
  } catch {
    return null;
  }
}

const CACHE_MS = 30_000;
let cache: { at: number; value: VendorSystem } | null = null;

export async function vendorSystem(
  database: Database | null,
  opts: SystemOptions,
  now = Date.now(),
): Promise<VendorSystem> {
  if (cache && now - cache.at < CACHE_MS) return cache.value;
  const home = os.homedir();
  const [d, m, db, up, bk] = await Promise.all([
    disk(opts, home),
    memory(opts.ramLimitMb ?? null),
    databaseBytes(database),
    dirSize(opts.uploadDir),
    dirSize(opts.backupDir),
  ]);
  const value: VendorSystem = {
    checkedAt: new Date(now).toISOString(),
    disk: d,
    memory: m,
    cpu: {
      load1: Math.max(0, Math.round((os.loadavg()[0] ?? 0) * 100) / 100),
      cores: Math.max(1, os.availableParallelism()),
    },
    storage: { databaseBytes: db, uploadsBytes: up, backupsBytes: bk },
    node: process.version,
  };
  cache = { at: now, value };
  return value;
}

export function resetSystemCache(): void {
  cache = null;
}
