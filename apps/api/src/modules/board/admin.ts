/**
 * Boshqaruv (B18, docs/06 §2): magazinlar ro'yxati va profili, magazin o'zgartirish
 * so'rovlarini tasdiqlash (docs/13 §6), audit jurnali, dilerlar (agentlar) ko'rsatkichlari.
 * Tahrir — ADMIN/MANAGER; direktor — faqat ko'rish (marshrutlarda tekshiriladi).
 */
import {
  FINAL_STATUSES,
  shopPatchSchema,
  tashkentDate,
  toIsoDay,
  type AdminShopDetail,
  type AdminShopList,
  type AdminShopPatch,
  type AgentBoard,
  type AuditList,
  type ShopRequest,
} from '@barff/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  like,
  lt,
  ne,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { imageUrl } from '../../lib/files';
import type { AuthContext } from '../../plugins/auth';
import { dayEnd, dayStart } from '../finance/common';
import { patchValues } from '../shops/service';
import { mapShops } from './map';

const PAGE = 50;
const like$ = (v: string) => `%${v.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

async function userIdOf(db: Db, publicId: string, role?: 'AGENT'): Promise<number> {
  const [u] = await db
    .select({ id: s.users.id })
    .from(s.users)
    .where(
      and(
        eq(s.users.publicId, publicId),
        isNull(s.users.deletedAt),
        role ? eq(s.users.role, role) : undefined,
      ),
    )
    .limit(1);
  if (!u) throw AppError.notFound('Xodim topilmadi');
  return u.id;
}

async function shopIdOf(db: Db, publicId: string) {
  const [row] = await db
    .select()
    .from(s.shops)
    .where(and(eq(s.shops.publicId, publicId), isNull(s.shops.deletedAt)))
    .limit(1);
  if (!row) throw AppError.notFound('Magazin topilmadi');
  return row;
}

/* ------------------------------------------------------------------ ro'yxat */

export async function adminShops(
  db: Db,
  q: {
    q?: string | undefined;
    status?: 'ACTIVE' | 'BLOCKED' | undefined;
    agentId?: string | undefined;
    page: number;
  },
): Promise<AdminShopList> {
  const conds = [isNull(s.shops.deletedAt)];
  if (q.q) {
    const t = like$(q.q);
    const m = or(
      like(s.shops.name, t),
      like(s.shops.ownerFullName, t),
      like(s.shops.ownerPhone, t),
      like(s.shops.addressText, t),
    );
    if (m) conds.push(m);
  }
  if (q.status) conds.push(eq(s.shops.status, q.status));
  if (q.agentId) {
    const uid = await userIdOf(db, q.agentId);
    const m = or(eq(s.shops.assignedAgentId, uid), eq(s.shops.createdBy, uid));
    if (m) conds.push(m);
  }
  const where = and(...conds);
  const [rows, total, pending] = await Promise.all([
    db
      .select({
        shop: s.shops,
        priceListName: s.priceLists.name,
        agentName: s.users.fullName,
        pending: sql<string>`(SELECT COUNT(*) FROM shop_change_requests r WHERE r.shop_id = ${s.shops.id} AND r.status = 'PENDING')`,
      })
      .from(s.shops)
      .innerJoin(s.priceLists, eq(s.priceLists.id, s.shops.priceListId))
      .leftJoin(s.users, eq(s.users.id, s.shops.assignedAgentId))
      .where(where)
      .orderBy(asc(s.shops.name), asc(s.shops.id))
      .limit(PAGE)
      .offset((q.page - 1) * PAGE),
    db.select({ n: count() }).from(s.shops).where(where),
    db
      .select({ n: count() })
      .from(s.shopChangeRequests)
      .where(eq(s.shopChangeRequests.status, 'PENDING')),
  ]);
  return {
    items: rows.map(({ shop, ...r }) => ({
      id: shop.publicId,
      name: shop.name,
      ownerFullName: shop.ownerFullName,
      phone: shop.ownerPhone,
      region: shop.region,
      district: shop.district,
      addressText: shop.addressText,
      status: shop.status,
      debt: Math.max(0, -shop.balance),
      creditLimit: shop.creditLimit,
      priceListName: r.priceListName,
      agentName: r.agentName,
      lastOrderAt: shop.lastOrderAt?.toISOString() ?? null,
      hasLocation: shop.lat !== null && shop.lng !== null,
      pendingRequests: Number(r.pending),
    })),
    total: total[0]?.n ?? 0,
    page: q.page,
    pageSize: PAGE,
    pendingRequests: pending[0]?.n ?? 0,
  };
}

/* ------------------------------------------------------------------ profil */

export async function adminShopDetail(db: Db, publicId: string): Promise<AdminShopDetail> {
  const row = await shopIdOf(db, publicId);
  const [base] = await mapShops(db, new Date(), eq(s.shops.id, row.id));
  if (!base) throw AppError.notFound('Magazin topilmadi');
  const [stats, recent, agent] = await Promise.all([
    db
      .select({
        n: count(),
        delivered: sql<string>`COALESCE(SUM(CASE WHEN ${s.orders.status} = 'DELIVERED' THEN ${s.orders.total} ELSE 0 END), 0)`,
        deliveredN: sql<string>`SUM(CASE WHEN ${s.orders.status} = 'DELIVERED' THEN 1 ELSE 0 END)`,
      })
      .from(s.orders)
      .where(and(eq(s.orders.shopId, row.id), isNull(s.orders.deletedAt))),
    db
      .select({
        id: s.orders.publicId,
        number: s.orders.number,
        status: s.orders.status,
        total: s.orders.total,
        createdAt: s.orders.createdAt,
      })
      .from(s.orders)
      .where(and(eq(s.orders.shopId, row.id), isNull(s.orders.deletedAt)))
      .orderBy(desc(s.orders.createdAt))
      .limit(10),
    row.assignedAgentId === null
      ? Promise.resolve([])
      : db
          .select({ id: s.users.publicId })
          .from(s.users)
          .where(eq(s.users.id, row.assignedAgentId))
          .limit(1),
  ]);
  const delivered = Number(stats[0]?.delivered ?? 0);
  const deliveredN = Number(stats[0]?.deliveredN ?? 0);
  return {
    shop: {
      ...base,
      inn: row.inn,
      extraPhone: row.extraPhone,
      photoUrl: row.photoKey ? imageUrl(row.photoKey) : null,
      ownerPhotoUrl: row.ownerPhotoKey ? imageUrl(row.ownerPhotoKey) : null,
      minOrderAmount: row.minOrderAmount,
      notes: row.notes,
      assignedAgentId: agent[0]?.id ?? null,
    },
    stats: {
      orders: stats[0]?.n ?? 0,
      delivered,
      avgCheck: deliveredN > 0 ? Math.round(delivered / deliveredN) : 0,
    },
    recentOrders: recent.map((o) => ({ ...o, createdAt: o.createdAt.toISOString() })),
  };
}

export async function adminPatchShop(
  db: Db,
  auth: AuthContext,
  publicId: string,
  p: AdminShopPatch,
  ip: string | null,
): Promise<AdminShopDetail> {
  const row = await shopIdOf(db, publicId);
  const set: Partial<typeof s.shops.$inferInsert> = {};
  if (p.status !== undefined) set.status = p.status;
  if (p.minOrderAmount !== undefined) set.minOrderAmount = p.minOrderAmount;
  if (p.notes !== undefined) set.notes = p.notes;
  if (p.creditLimit !== undefined) set.creditLimit = p.creditLimit;
  if (p.priceListId !== undefined) {
    const [pl] = await db
      .select({ id: s.priceLists.id })
      .from(s.priceLists)
      .where(eq(s.priceLists.id, p.priceListId))
      .limit(1);
    if (!pl) throw AppError.badRequest('Narx turi topilmadi');
    set.priceListId = pl.id;
  }
  if (p.assignedAgentId !== undefined) {
    set.assignedAgentId =
      p.assignedAgentId === null ? null : await userIdOf(db, p.assignedAgentId, 'AGENT');
  }
  if (Object.keys(set).length > 0) {
    const before = Object.fromEntries(
      Object.keys(set).map((k) => [k, row[k as keyof typeof row] ?? null]),
    );
    await db.transaction(async (tx) => {
      await tx.update(s.shops).set(set).where(eq(s.shops.id, row.id));
      await tx.insert(s.auditLogs).values({
        userId: auth.userId,
        action: 'shop.admin_update',
        entity: 'shop',
        entityId: row.publicId,
        before,
        after: set,
        ip,
      });
    });
  }
  return adminShopDetail(db, publicId);
}

/**
 * B67: magazinni o'chirish (yumshoq — `deleted_at`). Buyurtmalar tarixi va hisobotlar saqlanadi.
 * Faol (yakunlanmagan) buyurtmasi yoki qarzi/haqi (balans ≠ 0) bor magazin o'chirilmaydi.
 */
export async function adminDeleteShop(
  db: Db,
  auth: AuthContext,
  publicId: string,
  ip: string | null,
): Promise<void> {
  const row = await shopIdOf(db, publicId);
  const [active] = await db
    .select({ n: count() })
    .from(s.orders)
    .where(and(eq(s.orders.shopId, row.id), notInArray(s.orders.status, [...FINAL_STATUSES])));
  if ((active?.n ?? 0) > 0) {
    throw AppError.conflict('Magazinda yakunlanmagan buyurtmalar bor — avval ularni yakunlang');
  }
  if (row.balance !== 0) {
    throw AppError.conflict(
      'Magazin hisobi 0 emas (qarz yoki oldindan to‘lov bor) — avval hisob-kitob qiling',
    );
  }
  await db.transaction(async (tx) => {
    await tx.update(s.shops).set({ deletedAt: new Date() }).where(eq(s.shops.id, row.id));
    await tx.insert(s.auditLogs).values({
      userId: auth.userId,
      action: 'shop.admin_delete',
      entity: 'shop',
      entityId: row.publicId,
      before: { name: row.name, ownerFullName: row.ownerFullName, status: row.status },
      after: null,
      ip,
    });
  });
}

/* ------------------------------------------------------------------ o'zgartirish so'rovlari */

const FIELD_LABEL: Record<string, string> = {
  name: 'Nomi',
  ownerFullName: 'Egasi',
  ownerPhone: 'Telefon',
  extraPhone: 'Qo‘shimcha telefon',
  addressText: 'Manzil',
  landmark: 'Mo‘ljal',
  lat: 'Kenglik',
  lng: 'Uzunlik',
  region: 'Viloyat',
  district: 'Tuman',
  photoKey: 'Rasm',
  ownerPhotoKey: 'Egasining rasmi',
  creditLimit: 'Qarz limiti',
  inn: 'INN',
};

function show(v: unknown): string {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return JSON.stringify(v);
}

export async function shopRequests(db: Db): Promise<{ items: ShopRequest[] }> {
  const rows = await db
    .select({ req: s.shopChangeRequests, shop: s.shops, by: s.users.fullName })
    .from(s.shopChangeRequests)
    .innerJoin(s.shops, eq(s.shops.id, s.shopChangeRequests.shopId))
    .innerJoin(s.users, eq(s.users.id, s.shopChangeRequests.requestedBy))
    .where(and(eq(s.shopChangeRequests.status, 'PENDING'), isNull(s.shops.deletedAt)))
    .orderBy(asc(s.shopChangeRequests.createdAt))
    .limit(200);
  return {
    items: rows.map(({ req, shop, by }) => ({
      id: req.publicId,
      shopId: shop.publicId,
      shopName: shop.name,
      requestedBy: by,
      createdAt: req.createdAt.toISOString(),
      changes: Object.entries(req.changes)
        .filter(([k]) => k !== 'addressComponents' && k !== 'geoPrecision')
        .map(([field, to]) => ({
          field: FIELD_LABEL[field] ?? field,
          from: show(shop[field as keyof typeof shop]),
          to: show(to),
        })),
    })),
  };
}

export async function decideShopRequest(
  db: Db,
  auth: AuthContext,
  publicId: string,
  decision: 'APPROVE' | 'REJECT',
  comment: string | undefined,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [req] = await tx
      .select()
      .from(s.shopChangeRequests)
      .where(eq(s.shopChangeRequests.publicId, publicId))
      .for('update')
      .limit(1);
    if (!req) throw AppError.notFound('So‘rov topilmadi');
    if (req.status !== 'PENDING') throw AppError.conflict('So‘rov allaqachon ko‘rib chiqilgan');
    if (decision === 'APPROVE') {
      const parsed = shopPatchSchema.safeParse(req.changes);
      if (!parsed.success) throw AppError.badRequest('So‘rov ma’lumoti noto‘g‘ri');
      const values = patchValues(parsed.data);
      if (Object.keys(values).length > 0) {
        await tx.update(s.shops).set(values).where(eq(s.shops.id, req.shopId));
      }
    }
    await tx
      .update(s.shopChangeRequests)
      .set({
        status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        reviewedBy: auth.userId,
        reviewedAt: new Date(),
        reviewComment: comment ?? null,
      })
      .where(eq(s.shopChangeRequests.id, req.id));
    await tx.insert(s.auditLogs).values({
      userId: auth.userId,
      action: decision === 'APPROVE' ? 'shop.request_approved' : 'shop.request_rejected',
      entity: 'shop_change_request',
      entityId: req.publicId,
      before: null,
      after: req.changes,
    });
  });
}

/* ------------------------------------------------------------------ audit */

export async function auditList(
  db: Db,
  q: {
    q?: string | undefined;
    entity?: string | undefined;
    userId?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    before?: number | undefined;
    limit: number;
  },
): Promise<AuditList> {
  const conds = [];
  if (q.entity) conds.push(eq(s.auditLogs.entity, q.entity));
  if (q.userId) conds.push(eq(s.auditLogs.userId, await userIdOf(db, q.userId)));
  if (q.from) conds.push(gte(s.auditLogs.createdAt, dayStart(q.from)));
  if (q.to) conds.push(lt(s.auditLogs.createdAt, dayEnd(q.to)));
  if (q.before) conds.push(lt(s.auditLogs.id, q.before));
  if (q.q) {
    const t = like$(q.q);
    const m = or(like(s.auditLogs.action, t), like(s.auditLogs.entityId, t));
    if (m) conds.push(m);
  }
  const [rows, entities] = await Promise.all([
    db
      .select({
        log: s.auditLogs,
        userId: s.users.publicId,
        userName: s.users.fullName,
        role: s.users.role,
      })
      .from(s.auditLogs)
      .leftJoin(s.users, eq(s.users.id, s.auditLogs.userId))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(s.auditLogs.id))
      .limit(q.limit + 1),
    db
      .selectDistinct({ entity: s.auditLogs.entity })
      .from(s.auditLogs)
      .orderBy(asc(s.auditLogs.entity))
      .limit(100),
  ]);
  const page = rows.slice(0, q.limit);
  return {
    items: page.map((r) => ({
      id: r.log.id,
      at: r.log.createdAt.toISOString(),
      userId: r.userId,
      userName: r.userName,
      role: r.role,
      action: r.log.action,
      entity: r.log.entity,
      entityId: r.log.entityId,
      before: r.log.before ?? null,
      after: r.log.after ?? null,
      ip: r.log.ip,
    })),
    nextBefore: rows.length > q.limit ? (page.at(-1)?.log.id ?? null) : null,
    entities: entities.map((e) => e.entity),
  };
}

/* ------------------------------------------------------------------ dilerlar (agentlar) */

export async function agentBoard(
  db: Db,
  date: string | undefined,
  now = new Date(),
): Promise<AgentBoard> {
  const today = date ?? toIsoDay(tashkentDate(now));
  const t = tashkentDate(new Date(dayStart(today).getTime() + 6 * 3_600_000));
  const monthStart = dayStart(toIsoDay({ y: t.y, m: t.m, d: 1 }));
  const dStart = dayStart(today);
  const dEnd = dayEnd(today);
  const alive = and(
    isNull(s.orders.deletedAt),
    notInArray(s.orders.status, ['CANCELLED', 'REJECTED']),
  );
  const agents = await db
    .select({
      id: s.users.id,
      publicId: s.users.publicId,
      name: s.users.fullName,
      phone: s.users.phone,
      avatarUrl: s.users.avatarUrl,
      isActive: s.users.isActive,
      lastSeenAt: s.users.lastSeenAt,
    })
    .from(s.users)
    .where(and(eq(s.users.role, 'AGENT'), isNull(s.users.deletedAt)))
    .orderBy(asc(s.users.fullName));
  if (agents.length === 0) return { items: [] };
  const ids = agents.map((a) => a.id);
  const [day, month, shops] = await Promise.all([
    db
      .select({ agentId: s.orders.agentId, n: count(), v: sql<string>`SUM(${s.orders.total})` })
      .from(s.orders)
      .where(
        and(
          alive,
          inArray(s.orders.agentId, ids),
          gte(s.orders.createdAt, dStart),
          lt(s.orders.createdAt, dEnd),
        ),
      )
      .groupBy(s.orders.agentId),
    db
      .select({ agentId: s.orders.agentId, n: count(), v: sql<string>`SUM(${s.orders.total})` })
      .from(s.orders)
      .where(
        and(
          alive,
          inArray(s.orders.agentId, ids),
          gte(s.orders.createdAt, monthStart),
          lt(s.orders.createdAt, dEnd),
        ),
      )
      .groupBy(s.orders.agentId),
    db
      .select({
        agentId: s.shops.assignedAgentId,
        n: count(),
        debt: sql<string>`SUM(CASE WHEN ${s.shops.balance} < 0 THEN -${s.shops.balance} ELSE 0 END)`,
      })
      .from(s.shops)
      .where(
        and(
          isNull(s.shops.deletedAt),
          inArray(s.shops.assignedAgentId, ids),
          ne(s.shops.status, 'BLOCKED'),
        ),
      )
      .groupBy(s.shops.assignedAgentId),
  ]);
  return {
    items: agents.map((a) => {
      const d = day.find((x) => x.agentId === a.id);
      const m = month.find((x) => x.agentId === a.id);
      const sh = shops.find((x) => x.agentId === a.id);
      return {
        id: a.publicId,
        name: a.name,
        phone: a.phone,
        avatarUrl: a.avatarUrl,
        isActive: a.isActive,
        lastSeenAt: a.lastSeenAt?.toISOString() ?? null,
        shops: sh?.n ?? 0,
        todayOrders: d?.n ?? 0,
        todayAmount: Number(d?.v ?? 0),
        monthOrders: m?.n ?? 0,
        monthAmount: Number(m?.v ?? 0),
        debt: Number(sh?.debt ?? 0),
      };
    }),
  };
}
