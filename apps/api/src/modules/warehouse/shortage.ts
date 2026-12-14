import {
  type ShortageReport,
  type ShortageReportList,
  type shortageReportInputSchema,
  type shortageReportsQuerySchema,
} from '@barff/shared';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { z } from 'zod';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { ulid } from '../../lib/ulid';
import type { AuthContext } from '../../plugins/auth';
import { notifyRoles } from '../notify/hub';

/** B52: ombor kamomadi haqida xabar — adminga ma'lumot (bildirishnoma + Telegram). */

const author = alias(s.users, 'sr_author');
const seer = alias(s.users, 'sr_seer');

interface Row {
  r: typeof s.shortageReports.$inferSelect;
  authorName: string | null;
  seerName: string | null;
}

function toDto(x: Row): ShortageReport {
  return {
    id: x.r.publicId,
    items: x.r.items,
    note: x.r.note,
    status: x.r.status,
    createdByName: x.authorName ?? '',
    createdAt: x.r.createdAt.toISOString(),
    seenByName: x.seerName,
    seenAt: x.r.seenAt?.toISOString() ?? null,
  };
}

function select(db: Db) {
  return db
    .select({ r: s.shortageReports, authorName: author.fullName, seerName: seer.fullName })
    .from(s.shortageReports)
    .leftJoin(author, eq(author.id, s.shortageReports.createdBy))
    .leftJoin(seer, eq(seer.id, s.shortageReports.seenBy));
}

async function byPublicId(db: Db, publicId: string): Promise<ShortageReport> {
  const [row] = await select(db).where(eq(s.shortageReports.publicId, publicId)).limit(1);
  if (!row) throw AppError.notFound('Xabar topilmadi');
  return toDto(row);
}

export async function createShortageReport(
  db: Db,
  auth: AuthContext,
  input: z.output<typeof shortageReportInputSchema>,
): Promise<ShortageReport> {
  const ids = input.items.map((i) => i.productId);
  const products = ids.length
    ? await db
        .select({ id: s.products.publicId, name: s.products.nameUz })
        .from(s.products)
        .where(inArray(s.products.publicId, ids))
    : [];
  const nameOf = new Map(products.map((p) => [p.id, p.name]));
  const missing = ids.filter((id) => !nameOf.has(id));
  if (missing.length) throw AppError.badRequest('Mahsulot topilmadi', { productIds: missing });
  const items = input.items.map((i) => ({
    productId: i.productId,
    name: nameOf.get(i.productId) ?? '',
    qtyPacks: i.qtyPacks,
  }));
  const publicId = ulid();
  const note = input.note && input.note.length > 0 ? input.note : null;
  await db.insert(s.shortageReports).values({
    publicId,
    createdBy: auth.userId,
    items,
    note,
  });
  const [me] = await db
    .select({ name: s.users.fullName })
    .from(s.users)
    .where(eq(s.users.id, auth.userId));
  const lines = items.map((i) => `• ${i.name} — ${String(i.qtyPacks)} blok`);
  const body = [...lines, ...(note ? [note] : [])].join('\n');
  await notifyRoles(
    db,
    ['ADMIN', 'MANAGER'],
    'SHORTAGE_REPORT',
    (l) => ({
      title:
        l === 'ru'
          ? `Недостача на складе: ${me?.name ?? ''}`
          : l === 'uz-Cyrl'
            ? `Омборда камомад: ${me?.name ?? ''}`
            : `Omborda kamomad: ${me?.name ?? ''}`,
      body,
    }),
    true,
  );
  return byPublicId(db, publicId);
}

export async function shortageReports(
  db: Db,
  q: z.output<typeof shortageReportsQuerySchema>,
): Promise<ShortageReportList> {
  const [rows, [total], [unseen]] = await Promise.all([
    select(db)
      .orderBy(desc(s.shortageReports.createdAt), desc(s.shortageReports.id))
      .limit(q.limit)
      .offset((q.page - 1) * q.limit),
    db.select({ n: count() }).from(s.shortageReports),
    db.select({ n: count() }).from(s.shortageReports).where(eq(s.shortageReports.status, 'NEW')),
  ]);
  return {
    items: rows.map(toDto),
    total: total?.n ?? 0,
    page: q.page,
    unseen: unseen?.n ?? 0,
  };
}

/** Admin/menejer "Ko'rildi" — bir marta (qayta bosish o'zgartirmaydi). */
export async function markShortageSeen(
  db: Db,
  auth: AuthContext,
  publicId: string,
): Promise<ShortageReport> {
  await db
    .update(s.shortageReports)
    .set({ status: 'SEEN', seenBy: auth.userId, seenAt: new Date() })
    .where(and(eq(s.shortageReports.publicId, publicId), eq(s.shortageReports.status, 'NEW')));
  return byPublicId(db, publicId);
}
