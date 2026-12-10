/**
 * Hisobotlar (B18, docs/06 §2 `/admin/reports`): savdo (kun/magazin/mahsulot/hudud),
 * dilerlar, kuryer samaradorligi, qarzlar. Bitta jadval — ekranda (JSON), PDF va Excel.
 * Excel — o'zimizning yengil yozuvchi (lib/xlsx.ts), exceljs emas (SAVOLLAR #109).
 */
import {
  ACTIVITY_METRICS,
  ACTIVITY_MONEY_METRICS,
  formatMoney,
  type ActivityMetricKey,
  type BoardReport,
  type ReportView,
} from '@barff/shared';
import { and, count, desc, eq, gte, isNull, lt, notInArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import type { XlsxCell } from '../../lib/xlsx';
import { debtors } from '../finance/analytics';
import { daysBetween, resolveRange, tashkentDaySql } from '../finance/common';
import type { ReportTable } from '../finance/reports';
import { activityRange, activitySummary } from './activity';

const dmy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');
const DEAD = ['CANCELLED', 'REJECTED'] as const;
const MIN = 60_000;

interface Col {
  title: string;
  width: number;
  xw: number;
  align?: 'left' | 'right';
  money?: boolean;
}

export interface BoardTable extends ReportTable {
  moneyCols: number[];
}

function table(t: Omit<ReportTable, 'columns'> & { columns: Col[] }): BoardTable {
  return {
    ...t,
    columns: t.columns.map((c) => ({
      title: c.title,
      width: c.width,
      xw: c.xw,
      ...(c.align ? { align: c.align } : {}),
    })),
    moneyCols: t.columns.flatMap((c, i) => (c.money ? [i] : [])),
  };
}

export function toView(t: BoardTable): ReportView {
  return {
    title: t.title,
    subtitle: t.subtitle,
    columns: t.columns.map((c) => ({ title: c.title, align: c.align ?? 'left' })),
    money: t.moneyCols,
    rows: t.rows,
    totals: t.totals ?? null,
  };
}

const sum = (rows: XlsxCell[][], i: number) =>
  rows.reduce((a, r) => a + (typeof r[i] === 'number' ? r[i] : 0), 0);

export async function boardReport(
  db: Db,
  kind: BoardReport,
  q: { from?: string | undefined; to?: string | undefined },
): Promise<BoardTable> {
  const r = resolveRange(q);
  const sub = `${dmy(r.from)} — ${dmy(r.to)}`;
  const file = (name: string) => `${name}-${r.from}-${r.to}`;
  const inRange = and(
    isNull(s.orders.deletedAt),
    notInArray(s.orders.status, [...DEAD]),
    gte(s.orders.createdAt, r.start),
    lt(s.orders.createdAt, r.end),
  );

  if (kind === 'sales-daily') {
    const [made, cancelled, delivered] = await Promise.all([
      db
        .select({
          day: tashkentDaySql(s.orders.createdAt),
          n: count(),
          v: sql<string>`SUM(${s.orders.total})`,
        })
        .from(s.orders)
        .where(inRange)
        .groupBy(tashkentDaySql(s.orders.createdAt)),
      db
        .select({ day: tashkentDaySql(s.orders.createdAt), n: count() })
        .from(s.orders)
        .where(
          and(
            isNull(s.orders.deletedAt),
            eq(s.orders.status, 'CANCELLED'),
            gte(s.orders.createdAt, r.start),
            lt(s.orders.createdAt, r.end),
          ),
        )
        .groupBy(tashkentDaySql(s.orders.createdAt)),
      db
        .select({
          day: tashkentDaySql(s.orders.deliveredAt),
          v: sql<string>`SUM(${s.orders.total})`,
        })
        .from(s.orders)
        .where(
          and(
            isNull(s.orders.deletedAt),
            eq(s.orders.status, 'DELIVERED'),
            gte(s.orders.deliveredAt, r.start),
            lt(s.orders.deliveredAt, r.end),
          ),
        )
        .groupBy(tashkentDaySql(s.orders.deliveredAt)),
    ]);
    const rows: XlsxCell[][] = daysBetween(r.from, r.to).map((d) => {
      const m = made.find((x) => x.day === d);
      return [
        dmy(d),
        m?.n ?? 0,
        Number(m?.v ?? 0),
        Number(delivered.find((x) => x.day === d)?.v ?? 0),
        cancelled.find((x) => x.day === d)?.n ?? 0,
      ];
    });
    return table({
      title: 'Savdo — kunlar bo‘yicha',
      subtitle: sub,
      columns: [
        { title: 'Sana', width: 1.2, xw: 12 },
        { title: 'Buyurtmalar', width: 1, xw: 12, align: 'right' },
        { title: 'Buyurtma summasi', width: 1.6, xw: 18, align: 'right', money: true },
        { title: 'Yetkazilgan', width: 1.6, xw: 18, align: 'right', money: true },
        { title: 'Bekor', width: 0.8, xw: 10, align: 'right' },
      ],
      rows,
      totals: ['Jami', sum(rows, 1), sum(rows, 2), sum(rows, 3), sum(rows, 4)],
      fileName: file('savdo-kunlar'),
    });
  }

  if (kind === 'sales-shops') {
    const rows = await db
      .select({
        name: s.shops.name,
        region: s.shops.region,
        district: s.shops.district,
        agent: s.users.fullName,
        balance: s.shops.balance,
        n: count(),
        v: sql<string>`SUM(${s.orders.total})`,
      })
      .from(s.orders)
      .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
      .leftJoin(s.users, eq(s.users.id, s.shops.assignedAgentId))
      .where(inRange)
      .groupBy(
        s.shops.id,
        s.shops.name,
        s.shops.region,
        s.shops.district,
        s.users.fullName,
        s.shops.balance,
      )
      .orderBy(desc(sql`SUM(${s.orders.total})`))
      .limit(2000);
    const out: XlsxCell[][] = rows.map((x) => [
      x.name,
      `${x.region}, ${x.district}`,
      x.agent ?? '—',
      x.n,
      Number(x.v),
      Math.max(0, -x.balance),
    ]);
    return table({
      title: 'Savdo — magazinlar bo‘yicha',
      subtitle: sub,
      columns: [
        { title: 'Magazin', width: 2.2, xw: 28 },
        { title: 'Hudud', width: 2, xw: 26 },
        { title: 'Diler', width: 1.6, xw: 20 },
        { title: 'Buyurtmalar', width: 1, xw: 12, align: 'right' },
        { title: 'Summa', width: 1.5, xw: 16, align: 'right', money: true },
        { title: 'Joriy qarz', width: 1.5, xw: 16, align: 'right', money: true },
      ],
      rows: out,
      totals: ['Jami', '', '', sum(out, 3), sum(out, 4), sum(out, 5)],
      fileName: file('savdo-magazinlar'),
    });
  }

  if (kind === 'sales-products') {
    const rows = await db
      .select({
        name: s.products.nameUz,
        volume: s.products.volumeMl,
        packs: sql<string>`SUM(COALESCE(${s.orderItems.pickedQty}, ${s.orderItems.qtyPacks}))`,
        v: sql<string>`SUM(${s.orderItems.lineTotal})`,
      })
      .from(s.orderItems)
      .innerJoin(s.orders, eq(s.orders.id, s.orderItems.orderId))
      .innerJoin(s.products, eq(s.products.id, s.orderItems.productId))
      .where(inRange)
      .groupBy(s.products.id, s.products.nameUz, s.products.volumeMl)
      .orderBy(desc(sql`SUM(${s.orderItems.lineTotal})`));
    const total = rows.reduce((a, x) => a + Number(x.v), 0);
    const out: XlsxCell[][] = rows.map((x) => [
      `${x.name} ${String(x.volume)} ml`,
      Number(x.packs),
      Number(x.v),
      total > 0 ? `${((Number(x.v) / total) * 100).toFixed(1)}%` : '—',
    ]);
    return table({
      title: 'Savdo — mahsulotlar bo‘yicha',
      subtitle: sub,
      columns: [
        { title: 'Mahsulot', width: 2.6, xw: 32 },
        { title: 'Yashik', width: 1, xw: 12, align: 'right' },
        { title: 'Summa', width: 1.6, xw: 18, align: 'right', money: true },
        { title: 'Ulush', width: 1, xw: 10, align: 'right' },
      ],
      rows: out,
      totals: ['Jami', sum(out, 1), sum(out, 2), '100%'],
      fileName: file('savdo-mahsulotlar'),
    });
  }

  if (kind === 'sales-regions') {
    const rows = await db
      .select({
        region: s.shops.region,
        district: s.shops.district,
        shops: sql<string>`COUNT(DISTINCT ${s.shops.id})`,
        n: count(),
        v: sql<string>`SUM(${s.orders.total})`,
      })
      .from(s.orders)
      .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
      .where(inRange)
      .groupBy(s.shops.region, s.shops.district)
      .orderBy(desc(sql`SUM(${s.orders.total})`));
    const out: XlsxCell[][] = rows.map((x) => [
      x.region,
      x.district,
      Number(x.shops),
      x.n,
      Number(x.v),
    ]);
    return table({
      title: 'Savdo — hududlar bo‘yicha',
      subtitle: sub,
      columns: [
        { title: 'Viloyat', width: 1.8, xw: 22 },
        { title: 'Tuman', width: 1.8, xw: 22 },
        { title: 'Magazinlar', width: 1, xw: 12, align: 'right' },
        { title: 'Buyurtmalar', width: 1, xw: 12, align: 'right' },
        { title: 'Summa', width: 1.6, xw: 18, align: 'right', money: true },
      ],
      rows: out,
      totals: ['Jami', '', sum(out, 2), sum(out, 3), sum(out, 4)],
      fileName: file('savdo-hududlar'),
    });
  }

  if (kind === 'agents' || kind === 'couriers') {
    activityRange(q); // 31 kun chegarasi
    const sm = await activitySummary(db, { ...q, group: kind === 'agents' ? 'AGENT' : 'COURIER' });
    if (kind === 'agents') {
      const out: XlsxCell[][] = sm.users.map((u) => [
        u.name,
        u.metrics.orders ?? 0,
        u.metrics.amount ?? 0,
        u.metrics.avgCheck ?? 0,
        u.metrics.shopsVisited ?? 0,
        u.metrics.newShops ?? 0,
        u.metrics.cancelled ?? 0,
      ]);
      return table({
        title: 'Dilerlar (agentlar) samaradorligi',
        subtitle: sub,
        columns: [
          { title: 'Diler', width: 2, xw: 24 },
          { title: 'Buyurtmalar', width: 1, xw: 12, align: 'right' },
          { title: 'Summa', width: 1.5, xw: 16, align: 'right', money: true },
          { title: 'O‘rtacha chek', width: 1.4, xw: 16, align: 'right', money: true },
          { title: 'Magazinlar', width: 1, xw: 12, align: 'right' },
          { title: 'Yangi magazin', width: 1, xw: 14, align: 'right' },
          { title: 'Bekor', width: 0.8, xw: 10, align: 'right' },
        ],
        rows: out,
        totals: ['Jami', sum(out, 1), sum(out, 2), '', sum(out, 4), sum(out, 5), sum(out, 6)],
        fileName: file('dilerlar'),
      });
    }
    const out: XlsxCell[][] = sm.users.map((u) => {
      const d = u.metrics.delivered ?? 0;
      const late = u.metrics.late ?? 0;
      return [
        u.name,
        d,
        u.metrics.failed ?? 0,
        u.metrics.avgDeliveryMin ?? 0,
        late,
        d > 0 ? `${String(Math.round(((d - late) / d) * 100))}%` : '—',
        `${(u.metrics.distanceKm ?? 0).toFixed(1)} km`,
        u.metrics.cashCollected ?? 0,
      ];
    });
    return table({
      title: 'Kuryerlar samaradorligi',
      subtitle: sub,
      columns: [
        { title: 'Kuryer', width: 1.8, xw: 22 },
        { title: 'Yetkazdi', width: 0.9, xw: 10, align: 'right' },
        { title: 'Yetkazilmadi', width: 1, xw: 12, align: 'right' },
        { title: 'O‘rt. vaqt, daq', width: 1.1, xw: 14, align: 'right' },
        { title: 'Kechikdi', width: 0.9, xw: 10, align: 'right' },
        { title: 'O‘z vaqtida', width: 1, xw: 12, align: 'right' },
        { title: 'Masofa', width: 1, xw: 12, align: 'right' },
        { title: 'Naqd', width: 1.4, xw: 16, align: 'right', money: true },
      ],
      rows: out,
      totals: ['Jami', sum(out, 1), sum(out, 2), '', sum(out, 4), '', '', sum(out, 7)],
      fileName: file('kuryerlar'),
    });
  }

  // debts
  const d = await debtors(db, { filter: 'all' });
  const out: XlsxCell[][] = d.items.map((x) => [
    x.shopName,
    `${x.region}, ${x.district}`,
    x.agentName ?? '—',
    x.debt,
    x.creditLimit,
    x.oldestDays ?? '—',
    x.overdue ? 'ha' : '',
  ]);
  return table({
    title: 'Qarzlar',
    subtitle: `Holat: ${dmy(r.to)}`,
    columns: [
      { title: 'Magazin', width: 2.2, xw: 28 },
      { title: 'Hudud', width: 2, xw: 26 },
      { title: 'Diler', width: 1.6, xw: 20 },
      { title: 'Qarz', width: 1.4, xw: 16, align: 'right', money: true },
      { title: 'Limit', width: 1.4, xw: 16, align: 'right', money: true },
      { title: 'Kun', width: 0.7, xw: 8, align: 'right' },
      { title: 'Muddati o‘tgan', width: 1.1, xw: 14 },
    ],
    rows: out,
    totals: ['Jami', '', '', d.totalDebt, '', '', ''],
    fileName: file('qarzlar'),
  });
}

/* ------------------------------------------------------------------ faoliyat eksporti */

const METRIC_LABEL: Record<ActivityMetricKey, string> = {
  orders: 'buyurtma',
  amount: 'summa',
  shopsVisited: 'magazin',
  newShops: 'yangi magazin',
  cancelled: 'bekor',
  avgCheck: 'o‘rt. chek',
  farFromShop: 'uzoqdan',
  confirmed: 'tasdiqladi',
  picked: 'yig‘di',
  packs: 'yashik',
  avgPickMin: 'o‘rt. yig‘ish, daq',
  shortages: 'kamomad',
  handedOver: 'kuryerga berdi',
  delivered: 'yetkazdi',
  failed: 'yetkazilmadi',
  avgDeliveryMin: 'o‘rt. yetkazish, daq',
  late: 'kechikdi',
  cashCollected: 'naqd',
  cashHandedOver: 'topshirdi',
  distanceKm: 'km',
  edited: 'tahrir',
  rejected: 'rad',
  payments: 'to‘lov',
  paymentsAmount: 'to‘lov summasi',
  assigned: 'biriktirdi',
};

const GROUP_LABEL = { AGENT: 'Diler', WAREHOUSE: 'Omborchi', COURIER: 'Kuryer', ADMIN: 'Admin' };

const hm = (iso: string | null) =>
  iso ? new Date(new Date(iso).getTime() + 5 * 60 * MIN).toISOString().slice(11, 16) : '—';

export async function activityTable(
  db: Db,
  q: { from?: string | undefined; to?: string | undefined },
): Promise<BoardTable> {
  const sm = await activitySummary(db, q);
  const t = sm.totals;
  return table({
    title: 'Faoliyat hisoboti — kim nima qildi',
    subtitle: sm.from === sm.to ? dmy(sm.from) : `${dmy(sm.from)} — ${dmy(sm.to)}`,
    fields: [
      ['Buyurtmalar', `${String(t.orders)} ta · ${formatMoney(t.amount)}`],
      ['Yangi magazinlar', String(t.newShops)],
      ['Yig‘ilgan yashiklar', String(t.pickedPacks)],
      ['Yetkazildi / yetkazilmadi', `${String(t.delivered)} / ${String(t.failed)}`],
      ['Yig‘ilgan naqd', formatMoney(t.cashCollected)],
      ['Kuryerlar masofasi', `${t.distanceKm.toFixed(1)} km`],
    ],
    columns: [
      { title: 'Xodim', width: 1.8, xw: 24 },
      { title: 'Rol', width: 0.9, xw: 10 },
      { title: 'Ish vaqti', width: 1.1, xw: 14 },
      { title: 'Harakat', width: 0.8, xw: 10, align: 'right' },
      { title: 'Ko‘rsatkichlar', width: 5, xw: 70 },
    ],
    rows: sm.users
      .filter((u) => u.actions > 0)
      .map((u) => [
        u.name,
        GROUP_LABEL[u.group],
        `${hm(u.firstAt)}–${hm(u.lastAt)}`,
        u.actions,
        ACTIVITY_METRICS[u.group]
          .map((k) => {
            const v = u.metrics[k] ?? 0;
            const shown = ACTIVITY_MONEY_METRICS.includes(k) ? formatMoney(v) : String(v);
            return `${METRIC_LABEL[k]}: ${shown}`;
          })
          .join(' · '),
      ]),
    fileName: `faoliyat-${sm.from}-${sm.to}`,
  });
}
