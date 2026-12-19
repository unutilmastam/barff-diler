import {
  INVOICE_REGISTER_EXCLUDED,
  formatAmount,
  formatMoney,
  type BonusReport,
  type InvoiceList,
  type InvoiceListItem,
  type InvoiceListQuery,
  type InvoiceRegister,
  type InvoiceRegisterQuery,
} from '@barff/shared';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import type { AuthContext } from '../../plugins/auth';
import { dayEnd, dayStart } from '../finance/common';
import { requireAdminConfirmation } from '../orders/service';
import { warehouseInvoiceStatuses } from '../warehouse/service';

const agentU = alias(s.users, 'inv_agent');
/**
 * B91: bonus qatorining bir blok narxi — shu buyurtmadagi o'sha mahsulotning pullik qatoridan
 * (bonus qatorida narx 0 saqlanadi). Pullik qator bo'lmasa (eski buyurtma) — 0.
 */
export const bonusUnitPriceSql =
  sql<number>`COALESCE((SELECT MAX(paid_item.unit_price) FROM ${s.orderItems} AS paid_item WHERE paid_item.order_id = ${s.orderItems.orderId} AND paid_item.product_id = ${s.orderItems.productId} AND paid_item.is_bonus = false), 0)`.mapWith(
    Number,
  );

const packsSql =
  sql`(SELECT COALESCE(SUM(${s.orderItems.qtyPacks}), 0) FROM ${s.orderItems} WHERE ${s.orderItems.orderId} = ${s.orders.id} AND ${s.orderItems.isBonus} = false)`.mapWith(
    Number,
  );

/** Kim qaysi nakladnoyni ko'radi — `invoice.pdf` bilan bir xil (B44/B51). */
async function visibility(db: Db, auth: AuthContext): Promise<SQL | undefined> {
  const role = auth.role;
  if (role === 'WAREHOUSE') {
    return inArray(s.orders.status, warehouseInvoiceStatuses(await requireAdminConfirmation(db)));
  }
  if (role === 'COURIER') return eq(s.orders.courierId, auth.userId);
  if (role === 'AGENT') return eq(s.orders.agentId, auth.userId);
  return undefined;
}

const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

const select = {
  orderId: s.orders.publicId,
  invoiceNo: s.orders.invoiceNo,
  number: s.orders.number,
  createdAt: s.orders.createdAt,
  shopName: s.shops.name,
  shopId: s.orders.shopId,
  agentName: agentU.fullName,
  packs: packsSql,
  total: s.orders.total,
  discount: s.orders.discount,
  status: s.orders.status,
};

interface Row {
  orderId: string;
  invoiceNo: number | null;
  number: string;
  createdAt: Date;
  shopName: string;
  agentName: string | null;
  packs: number;
  total: number;
  status: InvoiceListItem['status'];
}

const toItem = (r: Row): InvoiceListItem => ({
  orderId: r.orderId,
  invoiceNo: r.invoiceNo ?? 0,
  number: r.number,
  createdAt: r.createdAt.toISOString(),
  shopName: r.shopName,
  agentName: r.agentName,
  packs: r.packs,
  total: r.total,
  status: r.status,
});

/** B77: nakladnoylar ro'yxati (yangisi tepada) va qidirish — raqam, magazin yoki buyurtma raqami. */
export async function listInvoices(
  db: Db,
  auth: AuthContext,
  query: InvoiceListQuery,
): Promise<InvoiceList> {
  const limit = query.limit ?? 50;
  const q = query.q?.replace(/^№\s*/, '').trim() ?? '';
  const conds: (SQL | undefined)[] = [
    isNull(s.orders.deletedAt),
    isNotNull(s.orders.invoiceNo),
    await visibility(db, auth),
  ];
  if (query.before) conds.push(lt(s.orders.invoiceNo, query.before));
  let exactFirst: SQL | undefined;
  if (/^\d{1,9}$/.test(q)) {
    // "12" → № 12 birinchi, keyin 120, 121 ... (raqam bilan boshlanadiganlar).
    const n = Number(q);
    conds.push(
      or(eq(s.orders.invoiceNo, n), like(sql`CAST(${s.orders.invoiceNo} AS CHAR)`, `${q}%`)),
    );
    exactFirst = sql`(${s.orders.invoiceNo} = ${n}) DESC`;
  } else if (q) {
    const pat = `%${escapeLike(q)}%`;
    conds.push(or(like(s.shops.name, pat), like(s.orders.number, pat)));
  }
  const rows = await db
    .select(select)
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .leftJoin(agentU, eq(agentU.id, s.orders.agentId))
    .where(and(...conds))
    .orderBy(...(exactFirst ? [exactFirst] : []), desc(s.orders.invoiceNo))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map(toItem),
    next: rows.length > limit && !exactFirst && last?.invoiceNo ? last.invoiceNo : null,
  };
}

/**
 * B77: reestr — davrdagi nakladnoylar (yaratilgan kuni, Toshkent vaqti), mahsulot bo'yicha jami.
 * Bekor qilingan / rad etilganlar kirmaydi. Zavod direktoriga hisobot uchun.
 */
export async function invoiceRegister(
  db: Db,
  query: Pick<InvoiceRegisterQuery, 'from' | 'to'>,
): Promise<InvoiceRegister> {
  const where = and(
    isNull(s.orders.deletedAt),
    isNotNull(s.orders.invoiceNo),
    notInArray(s.orders.status, [...INVOICE_REGISTER_EXCLUDED]),
    gte(s.orders.createdAt, dayStart(query.from)),
    lt(s.orders.createdAt, dayEnd(query.to)),
  );
  const rows = await db
    .select(select)
    .from(s.orders)
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .leftJoin(agentU, eq(agentU.id, s.orders.agentId))
    .where(where)
    .orderBy(asc(s.orders.invoiceNo));

  const items = await db
    .select({
      productId: s.products.publicId,
      name: sql<string>`MAX(JSON_UNQUOTE(JSON_EXTRACT(${s.orderItems.productSnapshot}, '$.nameUz')))`,
      volumeMl:
        sql<number>`MAX(CAST(JSON_EXTRACT(${s.orderItems.productSnapshot}, '$.volumeMl') AS SIGNED))`.mapWith(
          Number,
        ),
      measureUnit: sql<
        string | null
      >`MAX(JSON_UNQUOTE(JSON_EXTRACT(${s.orderItems.productSnapshot}, '$.measureUnit')))`,
      packs:
        sql<number>`SUM(CASE WHEN ${s.orderItems.isBonus} THEN 0 ELSE ${s.orderItems.qtyPacks} END)`.mapWith(
          Number,
        ),
      loose:
        sql<number>`SUM(CASE WHEN ${s.orderItems.isBonus} THEN 0 ELSE ${s.orderItems.qtyLoose} END)`.mapWith(
          Number,
        ),
      bonusPacks:
        sql<number>`SUM(CASE WHEN ${s.orderItems.isBonus} THEN ${s.orderItems.qtyPacks} ELSE 0 END)`.mapWith(
          Number,
        ),
      sum: sql<number>`SUM(${s.orderItems.lineTotal})`.mapWith(Number),
    })
    .from(s.orderItems)
    .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
    .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
    .where(where)
    .groupBy(s.products.publicId)
    .orderBy(desc(sql`SUM(${s.orderItems.qtyPacks})`));

  const invoices = rows.map(toItem);
  return {
    from: query.from,
    to: query.to,
    invoices,
    products: items.map((p) => ({
      productId: p.productId,
      name: p.name,
      volumeMl: p.volumeMl,
      measureUnit: p.measureUnit === 'g' ? 'g' : 'ml',
      packs: p.packs,
      loose: p.loose,
      bonusPacks: p.bonusPacks,
      sum: p.sum,
    })),
    totals: {
      invoices: invoices.length,
      shops: new Set(rows.map((r) => r.shopId)).size,
      packs: invoices.reduce((a, r) => a + r.packs, 0),
      discount: rows.reduce((a, r) => a + r.discount, 0),
      sum: invoices.reduce((a, r) => a + r.total, 0),
    },
  };
}

/**
 * B89: berilgan bonuslar — davrdagi har bir buyurtmaning bonus qatorlari (bekor qilingan /
 * rad etilganlarsiz), mahsulot bo'yicha va jami. Oy oxirida "nechta blok bonus berildi".
 */
export async function bonusReport(
  db: Db,
  query: Pick<InvoiceRegisterQuery, 'from' | 'to'>,
  /** B91: agent — faqat o'z buyurtmalari. */
  agentUserId?: number,
): Promise<BonusReport> {
  const rows = await db
    .select({
      orderId: s.orders.publicId,
      invoiceNo: s.orders.invoiceNo,
      number: s.orders.number,
      createdAt: s.orders.createdAt,
      shopId: s.orders.shopId,
      shopName: s.shops.name,
      agentName: agentU.fullName,
      status: s.orders.status,
      productId: s.products.publicId,
      snapshot: s.orderItems.productSnapshot,
      packs: s.orderItems.qtyPacks,
      unitPrice: bonusUnitPriceSql,
    })
    .from(s.orderItems)
    .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
    .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
    .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
    .leftJoin(agentU, eq(agentU.id, s.orders.agentId))
    .where(
      and(
        eq(s.orderItems.isBonus, true),
        isNull(s.orders.deletedAt),
        agentUserId !== undefined ? eq(s.orders.agentId, agentUserId) : undefined,
        notInArray(s.orders.status, [...INVOICE_REGISTER_EXCLUDED]),
        gte(s.orders.createdAt, dayStart(query.from)),
        lt(s.orders.createdAt, dayEnd(query.to)),
      ),
    )
    .orderBy(asc(s.orders.createdAt), asc(s.orderItems.id));

  const orders = new Map<string, BonusReport['orders'][number]>();
  const products = new Map<string, BonusReport['products'][number] & { ids: Set<string> }>();
  const shops = new Set<number>();
  for (const r of rows) {
    shops.add(r.shopId);
    const line = {
      productId: r.productId,
      name: r.snapshot.nameUz,
      volumeMl: r.snapshot.volumeMl,
      measureUnit: r.snapshot.measureUnit === 'g' ? ('g' as const) : ('ml' as const),
      packs: r.packs,
      unitPrice: r.unitPrice,
      value: r.packs * r.unitPrice,
    };
    const o = orders.get(r.orderId) ?? {
      orderId: r.orderId,
      invoiceNo: r.invoiceNo,
      number: r.number,
      createdAt: r.createdAt.toISOString(),
      shopName: r.shopName,
      agentName: r.agentName,
      status: r.status,
      packs: 0,
      value: 0,
      lines: [],
    };
    o.packs += r.packs;
    o.value += line.value;
    o.lines.push(line);
    orders.set(r.orderId, o);
    const p = products.get(r.productId) ?? {
      productId: line.productId,
      name: line.name,
      volumeMl: line.volumeMl,
      measureUnit: line.measureUnit,
      packs: 0,
      orders: 0,
      value: 0,
      ids: new Set<string>(),
    };
    p.packs += r.packs;
    p.value += line.value;
    p.ids.add(r.orderId);
    p.orders = p.ids.size;
    products.set(r.productId, p);
  }
  const list = [...orders.values()];
  return {
    from: query.from,
    to: query.to,
    orders: list,
    products: [...products.values()]
      .map((p) => ({
        productId: p.productId,
        name: p.name,
        volumeMl: p.volumeMl,
        measureUnit: p.measureUnit,
        packs: p.packs,
        orders: p.orders,
        value: p.value,
      }))
      .sort((a, b) => b.packs - a.packs),
    totals: {
      orders: list.length,
      shops: shops.size,
      packs: list.reduce((a, o) => a + o.packs, 0),
      value: list.reduce((a, o) => a + o.value, 0),
    },
  };
}

const dmy = (iso: string) => iso.split('-').reverse().join('.');
export const registerPeriod = (r: Pick<InvoiceRegister, 'from' | 'to'>) =>
  r.from === r.to ? dmy(r.from) : `${dmy(r.from)} – ${dmy(r.to)}`;

export const productLabel = (p: InvoiceRegister['products'][number]) =>
  `${p.name} ${formatAmount(p.volumeMl, p.measureUnit)}`;

export const packsLabel = (packs: number, loose: number) =>
  loose > 0 ? `${String(packs)} blok + ${String(loose)} dona` : `${String(packs)} blok`;

export { formatMoney };
