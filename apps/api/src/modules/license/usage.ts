/**
 * SMY ilovasi uchun statistika (docs/09 §1): VENDOR zavodning buyurtma, moliya va magazin
 * ma'lumotlarini KO'RMAYDI — faqat sonlar (summalarsiz, ismlarsiz).
 */
import { APP_VERSION } from '../../config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { VendorHealth, VendorUsage } from '@barff/shared';
import { and, count, eq, gte, isNull, ne, sql } from 'drizzle-orm';
import type { Database, Db } from '../../db/client';
import { resolveMigrationsDir } from '../../db/migrate';
import * as s from '../../db/schema';
import { serverErrorsLast24h } from '../../lib/error-stats';

const STARTED_AT = new Date();
const USAGE_MONTHS = 6;

export async function vendorUsage(db: Db, now: Date): Promise<VendorUsage> {
  const [shops] = await db.select({ n: count() }).from(s.shops).where(isNull(s.shops.deletedAt));
  const byRole = await db
    .select({ role: s.users.role, n: count() })
    .from(s.users)
    .where(and(eq(s.users.isActive, true), ne(s.users.role, 'VENDOR')))
    .groupBy(s.users.role);
  const since30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const [active] = await db
    .select({ n: count() })
    .from(s.users)
    .where(and(gte(s.users.lastSeenAt, since30), ne(s.users.role, 'VENDOR')));

  // Oxirgi 6 oy (Toshkent oyi bo'yicha), bo'sh oylar ham 0 bilan.
  const t = new Date(now.getTime() + 5 * 60 * 60 * 1000);
  const months: string[] = [];
  for (let i = USAGE_MONTHS - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - i, 1));
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  const firstMonth = months[0] ?? '1970-01';
  const fromUtc = new Date(`${firstMonth}-01T00:00:00+05:00`);
  const monthExpr = sql<string>`DATE_FORMAT(DATE_ADD(${s.orders.createdAt}, INTERVAL 5 HOUR), '%Y-%m')`;
  const orderRows = await db
    .select({ month: monthExpr, n: count() })
    .from(s.orders)
    .where(and(gte(s.orders.createdAt, fromUtc), isNull(s.orders.deletedAt)))
    .groupBy(monthExpr);
  const perMonth = new Map(orderRows.map((r) => [r.month, r.n]));

  const usersByRole = Object.fromEntries(byRole.map((r) => [r.role, r.n]));
  return {
    shops: shops?.n ?? 0,
    agents: usersByRole.AGENT ?? 0,
    activeUsers30d: active?.n ?? 0,
    usersByRole,
    ordersByMonth: months.map((month) => ({ month, count: perMonth.get(month) ?? 0 })),
  };
}

function migrationTag(when: number): string | null {
  try {
    const journal = JSON.parse(
      readFileSync(join(resolveMigrationsDir(), 'meta', '_journal.json'), 'utf8'),
    ) as { entries?: { when: number; tag: string }[] };
    return journal.entries?.find((e) => e.when === when)?.tag ?? null;
  } catch {
    return null;
  }
}

export async function vendorHealth(database: Database): Promise<VendorHealth> {
  const ok = await database.ping();
  let lastMigration: string | null = null;
  if (ok) {
    try {
      const [rows] = await database.pool.query(
        'SELECT created_at AS at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1',
      );
      const at = Array.isArray(rows) ? (rows[0] as { at?: unknown } | undefined)?.at : undefined;
      if (typeof at === 'number' || typeof at === 'string') {
        lastMigration = migrationTag(Number(at)) ?? String(at);
      }
    } catch {
      lastMigration = null;
    }
  }
  return {
    version: APP_VERSION,
    startedAt: STARTED_AT.toISOString(),
    uptimeSec: Math.round(process.uptime()),
    db: ok ? 'ok' : 'error',
    errors24h: serverErrorsLast24h(),
    lastMigration,
  };
}
