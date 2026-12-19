import {
  DOC_MANIFEST_DEFAULT_DAYS,
  DOC_MANIFEST_LIMIT,
  RESET_MARKER_KEY,
  type DocFile,
  type DocManifest,
  type DocManifestQuery,
} from '@barff/shared';
import { and, asc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { imageUrl } from '../../lib/files';
import { scopedOrders } from '../../lib/scope';
import type { AuthContext } from '../../plugins/auth';
import { toReceipt } from './receipts';
import { warehouseInvoiceStatuses } from '../warehouse/service';
import { deliveryProofOf, requireAdminConfirmation } from './service';

/**
 * B63: hujjatlar manifesti — kompyuterda avtomatik saqlash (arxiv) uchun.
 * "O'zgargan vaqt" = buyurtma `updatedAt` yoki uning oxirgi cheki (chek `updatedAt` ni
 * o'zgartirmaydi — receipts.ts), shuning uchun yangi chek ham manifestga tushadi.
 */
const changedAtSql = sql<Date>`GREATEST(${s.orders.updatedAt}, COALESCE((SELECT MAX(${s.receipts.createdAt}) FROM ${s.receipts} WHERE ${s.receipts.orderId} = ${s.orders.id}), ${s.orders.updatedAt}))`;

/** B93: oxirgi to'liq tozalash vaqti (`settings`), yo'q bo'lsa `null`. */
async function lastResetAt(db: Db): Promise<string | null> {
  const [row] = await db
    .select({ value: s.settings.value })
    .from(s.settings)
    .where(eq(s.settings.key, RESET_MARKER_KEY))
    .limit(1);
  return typeof row?.value === 'string' ? row.value : null;
}

export async function documentManifest(
  db: Db,
  auth: AuthContext,
  query: DocManifestQuery,
  now = new Date(),
): Promise<DocManifest> {
  const limit = query.limit ?? DOC_MANIFEST_LIMIT;
  const since = query.since
    ? new Date(query.since)
    : new Date(now.getTime() - DOC_MANIFEST_DEFAULT_DAYS * 86_400_000);
  const at = sql.param(since, s.orders.updatedAt);
  const cursor = query.after
    ? or(
        sql`${changedAtSql} > ${at}`,
        and(sql`${changedAtSql} = ${at}`, gt(s.orders.publicId, query.after)),
      )
    : sql`${changedAtSql} > ${at}`;

  const rows = await db
    .select({
      id: s.orders.id,
      publicId: s.orders.publicId,
      number: s.orders.number,
      status: s.orders.status,
      createdAt: s.orders.createdAt,
      changedAt: sql`${changedAtSql}`.mapWith(s.orders.updatedAt),
      shopName: s.shops.name,
    })
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .where(scopedOrders(auth, isNull(s.orders.deletedAt), cursor))
    .orderBy(asc(changedAtSql), asc(s.orders.publicId))
    .limit(limit);

  const resetAt = await lastResetAt(db);
  if (rows.length === 0) {
    return { items: [], next: null, serverTime: now.toISOString(), resetAt };
  }

  const ids = rows.map((r) => r.id);
  const [files, events, receipts, adminGate] = await Promise.all([
    db
      .select({ orderId: s.orderFiles.orderId, path: s.orderFiles.path })
      .from(s.orderFiles)
      .where(and(inArray(s.orderFiles.orderId, ids), eq(s.orderFiles.kind, 'PACKED_PHOTO')))
      .orderBy(asc(s.orderFiles.id)),
    db
      .select({
        orderId: s.orderEvents.orderId,
        toStatus: s.orderEvents.toStatus,
        meta: s.orderEvents.meta,
        createdAt: s.orderEvents.createdAt,
      })
      .from(s.orderEvents)
      .where(and(inArray(s.orderEvents.orderId, ids), eq(s.orderEvents.toStatus, 'DELIVERED')))
      .orderBy(asc(s.orderEvents.id)),
    db
      .select()
      .from(s.receipts)
      .where(inArray(s.receipts.orderId, ids))
      .orderBy(asc(s.receipts.createdAt)),
    auth.role === 'WAREHOUSE' ? requireAdminConfirmation(db) : Promise.resolve(false),
  ]);

  const packed = new Map<number, string>();
  for (const f of files) packed.set(f.orderId, f.path);
  const invoiceOk =
    auth.role === 'WAREHOUSE' ? new Set<string>(warehouseInvoiceStatuses(adminGate)) : null;

  const items = rows.map((r) => {
    const out: DocFile[] = [];
    const p = packed.get(r.id);
    if (p) out.push({ kind: 'PACKED_PHOTO', url: imageUrl(p) });
    const proof = deliveryProofOf(events.filter((e) => e.orderId === r.id));
    if (proof?.photoUrl) out.push({ kind: 'PROOF_PHOTO', url: proof.photoUrl });
    if (proof?.signatureUrl) out.push({ kind: 'SIGNATURE', url: proof.signatureUrl });
    return {
      orderId: r.publicId,
      number: r.number,
      shopName: r.shopName,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.changedAt.toISOString(),
      invoicePath:
        !invoiceOk || invoiceOk.has(r.status) ? `/orders/${r.publicId}/invoice.pdf` : null,
      files: out,
      receipts: receipts.filter((x) => x.orderId === r.id).map(toReceipt),
    };
  });
  const last = items.at(-1);
  return {
    items,
    next: rows.length === limit && last ? { since: last.updatedAt, after: last.orderId } : null,
    serverTime: now.toISOString(),
    resetAt,
  };
}
