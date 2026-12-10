/**
 * Moliya hujjatlari (B17, docs/10 §A7–A8): akt-sverka, to'lov kvitansiyasi, Z-hisobot va
 * hisobotlar — PDF (pdf-lib) yoki Excel (lib/xlsx.ts). Bitta jadval tuzilmasi ikkala formatga.
 */
import {
  agingBucket,
  formatMoney,
  type FinanceReport,
  type Payment,
  type Reconciliation,
} from '@barff/shared';
import { and, asc, desc, eq, gte, isNull, lt, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { tashkentDateTime } from '../../lib/invoice-pdf';
import { renderTablePdf, type TableColumn } from '../../lib/table-pdf';
import { renderXlsx, type XlsxCell } from '../../lib/xlsx';
import { companyRequisites } from '../warehouse/service';
import { debtors, overview, profit } from './analytics';
import { listClosings, listMovements } from './cash';
import { resolveRange, tashkentDaySql } from './common';
import { listExpenses } from './expenses';

interface Col extends TableColumn {
  /** Excel ustun kengligi (belgi). */
  xw: number;
}

export interface ReportTable {
  title: string;
  subtitle: string;
  fields?: (readonly [string, string])[];
  columns: Col[];
  rows: XlsxCell[][];
  totals?: XlsxCell[];
  notes?: string[];
  signatures?: string[];
  fileName: string;
}

export interface RenderedFile {
  data: Buffer | Uint8Array;
  contentType: string;
  fileName: string;
}

const dmy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');
const money = (n: number) => formatMoney(n, false);
const period = (from: string, to: string) => `${dmy(from)} — ${dmy(to)}`;

const KIND_LABEL: Record<Reconciliation['rows'][number]['kind'], string> = {
  ORDER: 'Buyurtma',
  PAYMENT: 'To‘lov',
  REVERSAL: 'Storno',
  ADJUSTMENT: 'Tuzatish',
};

const METHOD_LABEL: Record<Payment['method'], string> = {
  CASH: 'Naqd',
  TRANSFER: 'O‘tkazma',
  ONLINE: 'Onlayn',
};

export async function renderReport(
  db: Db,
  t: ReportTable,
  format: 'pdf' | 'xlsx',
): Promise<RenderedFile> {
  if (format === 'xlsx') {
    const preface = [t.title, t.subtitle, ...(t.fields ?? []).map(([k, v]) => `${k}: ${v}`)];
    const rows = t.totals ? [...t.rows, t.totals] : t.rows;
    return {
      data: renderXlsx({
        name: t.title,
        preface,
        header: t.columns.map((c) => c.title),
        rows: [...rows, ...(t.notes ?? []).map((n) => [n])],
        widths: t.columns.map((c) => c.xw),
      }),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileName: `${t.fileName}.xlsx`,
    };
  }
  const rq = await companyRequisites(db);
  const show = (v: XlsxCell, i: number) =>
    v === null
      ? ''
      : typeof v === 'number' && t.columns[i]?.align === 'right'
        ? money(v)
        : String(v);
  return {
    data: await renderTablePdf({
      title: t.title,
      subtitle: t.subtitle,
      company: rq.name,
      ...(t.fields ? { fields: t.fields } : {}),
      columns: t.columns,
      rows: t.rows.map((r) => r.map(show)),
      ...(t.totals ? { totals: t.totals.map(show) } : {}),
      ...(t.notes ? { notes: t.notes } : {}),
      ...(t.signatures ? { signatures: t.signatures } : {}),
    }),
    contentType: 'application/pdf',
    fileName: `${t.fileName}.pdf`,
  };
}

/* ------------------------------------------------------------------ akt-sverka */

export function reconciliationTable(rec: Reconciliation, company: string): ReportTable {
  const bal = (n: number) =>
    n < 0 ? `qarz ${formatMoney(-n)}` : n > 0 ? `avans ${formatMoney(n)}` : '0';
  return {
    title: 'Akt-sverka (o‘zaro hisob-kitob)',
    subtitle: period(rec.from, rec.to),
    fields: [
      ['Magazin', rec.shop.name],
      ['Egasi', `${rec.shop.ownerName}, ${rec.shop.phone}`],
      ['Yetkazib beruvchi', company],
      ['Davr boshiga', bal(rec.opening)],
    ],
    columns: [
      { title: 'Sana', width: 1.3, xw: 18 },
      { title: 'Turi', width: 1.2, xw: 12 },
      { title: 'Hujjat', width: 2, xw: 24 },
      { title: 'Qarz (buyurtma)', width: 1.6, align: 'right', xw: 16 },
      { title: 'To‘lov', width: 1.6, align: 'right', xw: 16 },
      { title: 'Qoldiq', width: 1.6, align: 'right', xw: 16 },
    ],
    rows: rec.rows.map((r) => [
      tashkentDateTime(new Date(r.date)),
      KIND_LABEL[r.kind],
      r.ref,
      r.debit || null,
      r.credit || null,
      r.balance,
    ]),
    totals: ['Jami', '', '', rec.totalDebit, rec.totalCredit, rec.closing],
    notes: [`Davr oxiriga: ${bal(rec.closing)}`],
    signatures: [`${company}: F.I.Sh., imzo`, `${rec.shop.name}: F.I.Sh., imzo`],
    fileName: `akt-sverka-${rec.from}-${rec.to}`,
  };
}

/* ------------------------------------------------------------------ kvitansiya */

export function receiptTable(p: Payment): ReportTable {
  return {
    title: `To‘lov kvitansiyasi № ${String(p.id)}`,
    subtitle: tashkentDateTime(new Date(p.createdAt)),
    fields: [
      ['Magazin', p.shopName],
      ['Usul', METHOD_LABEL[p.method]],
      ['Kassa', p.accountName ?? 'Kuryer orqali'],
      ['Qabul qildi', p.createdByName ?? '—'],
      ...(p.note ? [['Izoh', p.note] as const] : []),
      ...(p.reversed ? [['Holat', `STORNO: ${p.reverseReason ?? ''}`] as const] : []),
    ],
    columns: [
      { title: 'Buyurtma', width: 3, xw: 24 },
      { title: 'Summa', width: 2, align: 'right', xw: 16 },
    ],
    rows: p.orders.length > 0 ? p.orders.map((n) => [`№ ${n}`, null]) : [['Avans', p.amount]],
    totals: ['JAMI', p.amount],
    signatures: ['Topshirdi: F.I.Sh., imzo', 'Qabul qildi: F.I.Sh., imzo'],
    fileName: `kvitansiya-${String(p.id)}`,
  };
}

/* ------------------------------------------------------------------ Z-hisobot */

export async function zReportTable(db: Db, closingId: number): Promise<ReportTable> {
  const [c] = await db.select().from(s.cashClosings).where(eq(s.cashClosings.id, closingId));
  if (!c) throw AppError.notFound('Yopilgan kun topilmadi');
  const closing = (await listClosings(db, c.cashAccountId)).find((x) => x.id === c.id);
  const mv = await listMovements(db, {
    accountId: c.cashAccountId,
    from: c.date,
    to: c.date,
    limit: 200,
  });
  const items = [...mv.items].reverse();
  return {
    title: `Z-hisobot: ${closing?.accountName ?? ''}`,
    subtitle: dmy(c.date),
    fields: [
      ['Kun boshiga', formatMoney(c.opening)],
      ['Kirim', formatMoney(c.totalIn)],
      ['Chiqim', formatMoney(c.totalOut)],
      ['Hisob bo‘yicha', formatMoney(c.closing)],
      ['Sanalgan', formatMoney(c.counted)],
      ['Farq', formatMoney(c.diff)],
      ...(c.note ? [['Izoh', c.note] as const] : []),
      ['Yopdi', closing?.closedByName ?? '—'],
    ],
    columns: [
      { title: 'Vaqt', width: 1.3, xw: 18 },
      { title: 'Turi', width: 1.3, xw: 14 },
      { title: 'Kimdan / nima', width: 2.6, xw: 30 },
      { title: 'Kirim', width: 1.4, align: 'right', xw: 14 },
      { title: 'Chiqim', width: 1.4, align: 'right', xw: 14 },
    ],
    rows: items.map((m) => [
      tashkentDateTime(new Date(m.createdAt)).slice(11),
      MOVE_LABEL[m.type] ?? m.type,
      m.ref ?? m.note ?? '',
      m.amount > 0 ? m.amount : null,
      m.amount < 0 ? -m.amount : null,
    ]),
    totals: ['Jami', '', '', c.totalIn, c.totalOut],
    signatures: ['Kassir: F.I.Sh., imzo', 'Tekshirdi: F.I.Sh., imzo'],
    fileName: `z-hisobot-${c.date}`,
  };
}

const MOVE_LABEL: Record<string, string> = {
  IN_PAYMENT: 'To‘lov',
  IN_COURIER: 'Kuryerdan',
  OUT_EXPENSE: 'Xarajat',
  TRANSFER_IN: 'O‘tkazma +',
  TRANSFER_OUT: 'O‘tkazma −',
  ADJUST: 'Tuzatish',
  REVERSAL: 'Storno',
};

/* ------------------------------------------------------------------ hisobotlar */

export async function reportTable(
  db: Db,
  kind: FinanceReport,
  q: { from?: string | undefined; to?: string | undefined },
): Promise<ReportTable> {
  const r = resolveRange(q);
  const sub = period(r.from, r.to);
  const file = (n: string) => `${n}-${r.from}-${r.to}`;
  switch (kind) {
    case 'cash-daily': {
      const day = tashkentDaySql(s.cashMovements.createdAt);
      const rows = await db
        .select({
          day,
          account: s.cashAccounts.name,
          inn: sql<string>`SUM(CASE WHEN ${s.cashMovements.amount} > 0 THEN ${s.cashMovements.amount} ELSE 0 END)`,
          out: sql<string>`SUM(CASE WHEN ${s.cashMovements.amount} < 0 THEN -${s.cashMovements.amount} ELSE 0 END)`,
        })
        .from(s.cashMovements)
        .innerJoin(s.cashAccounts, eq(s.cashAccounts.id, s.cashMovements.cashAccountId))
        .where(and(gte(s.cashMovements.createdAt, r.start), lt(s.cashMovements.createdAt, r.end)))
        .groupBy(day, s.cashAccounts.id)
        .orderBy(asc(day), asc(s.cashAccounts.id));
      const data = rows.map((x) => [dmy(x.day), x.account, Number(x.inn), Number(x.out)]);
      return {
        title: 'Kunlik kassa',
        subtitle: sub,
        columns: [
          { title: 'Sana', width: 1.2, xw: 12 },
          { title: 'Kassa', width: 2.4, xw: 26 },
          { title: 'Kirim', width: 1.6, align: 'right', xw: 16 },
          { title: 'Chiqim', width: 1.6, align: 'right', xw: 16 },
        ],
        rows: data,
        totals: [
          'Jami',
          '',
          data.reduce((a, x) => a + Number(x[2]), 0),
          data.reduce((a, x) => a + Number(x[3]), 0),
        ],
        fileName: file('kassa'),
      };
    }
    case 'revenue': {
      const o = await overview(db, r);
      return {
        title: 'Tushum va to‘lovlar',
        subtitle: sub,
        columns: [
          { title: 'Sana', width: 1.2, xw: 12 },
          { title: 'Yetkazilgan', width: 1.6, align: 'right', xw: 16 },
          { title: 'To‘langan', width: 1.6, align: 'right', xw: 16 },
          { title: 'Debitorlik', width: 1.6, align: 'right', xw: 16 },
        ],
        rows: o.series.map((x) => [dmy(x.date), x.revenue, x.paid, x.receivable]),
        totals: ['Jami', o.kpi.revenue, o.kpi.paid, null],
        fileName: file('tushum'),
      };
    }
    case 'shops': {
      const rows = await db
        .select({
          name: s.shops.name,
          orders: sql<string>`COUNT(${s.orders.id})`,
          revenue: sql<string>`COALESCE(SUM(${s.orders.total}), 0)`,
          paid: sql<string>`COALESCE(SUM(${s.orders.paidAmount}), 0)`,
          balance: s.shops.balance,
        })
        .from(s.orders)
        .innerJoin(s.shops, eq(s.shops.id, s.orders.shopId))
        .where(
          and(
            eq(s.orders.status, 'DELIVERED'),
            isNull(s.orders.deletedAt),
            gte(s.orders.deliveredAt, r.start),
            lt(s.orders.deliveredAt, r.end),
          ),
        )
        .groupBy(s.shops.id)
        .orderBy(desc(sql`SUM(${s.orders.total})`));
      const data = rows.map((x) => [
        x.name,
        Number(x.orders),
        Number(x.revenue),
        Number(x.paid),
        x.balance < 0 ? -x.balance : 0,
      ]);
      return {
        title: 'Magazinlar bo‘yicha',
        subtitle: sub,
        columns: [
          { title: 'Magazin', width: 2.6, xw: 30 },
          { title: 'Buyurtma', width: 0.9, xw: 10 },
          { title: 'Summa', width: 1.5, align: 'right', xw: 16 },
          { title: 'To‘langan', width: 1.5, align: 'right', xw: 16 },
          { title: 'Joriy qarz', width: 1.5, align: 'right', xw: 16 },
        ],
        rows: data,
        totals: [
          'Jami',
          data.reduce((a, x) => a + Number(x[1]), 0),
          data.reduce((a, x) => a + Number(x[2]), 0),
          data.reduce((a, x) => a + Number(x[3]), 0),
          null,
        ],
        fileName: file('magazinlar'),
      };
    }
    case 'aging': {
      const d = await debtors(db, { filter: 'all' });
      const rows = d.items.filter((x) => x.debt > 0);
      return {
        title: 'Qarz yoshi (aging)',
        subtitle: `Holat: ${dmy(r.to)}`,
        columns: [
          { title: 'Magazin', width: 2.4, xw: 30 },
          { title: 'Agent', width: 1.6, xw: 20 },
          { title: 'Kun', width: 0.7, xw: 8 },
          { title: 'Guruh', width: 0.9, xw: 10 },
          { title: 'Qarz', width: 1.5, align: 'right', xw: 16 },
          { title: 'Limit', width: 1.5, align: 'right', xw: 16 },
        ],
        rows: rows.map((x) => [
          x.shopName,
          x.agentName ?? '—',
          x.oldestDays,
          x.oldestDays === null ? '—' : agingBucket(x.oldestDays),
          x.debt,
          x.creditLimit,
        ]),
        totals: ['Jami', '', null, '', d.totalDebt, null],
        fileName: `qarzlar-${r.to}`,
      };
    }
    case 'expenses': {
      const e = await listExpenses(db, { from: r.from, to: r.to });
      return {
        title: 'Xarajatlar',
        subtitle: sub,
        columns: [
          { title: 'Sana', width: 1.1, xw: 12 },
          { title: 'Kategoriya', width: 1.6, xw: 18 },
          { title: 'Izoh', width: 2.4, xw: 30 },
          { title: 'Kassa', width: 1.4, xw: 18 },
          { title: 'Summa', width: 1.4, align: 'right', xw: 16 },
        ],
        rows: e.items
          .filter((x) => !x.cancelled)
          .map((x) => [dmy(x.spentAt), x.categoryName, x.note ?? '', x.accountName, x.amount]),
        totals: ['Jami', '', '', '', e.total],
        fileName: file('xarajatlar'),
      };
    }
    case 'courier-cash': {
      const rows = await db
        .select({
          at: s.deliveryTrips.handedOverAt,
          courier: s.users.fullName,
          expected: s.deliveryTrips.cashTotal,
          counted: s.deliveryTrips.cashCounted,
          note: s.deliveryTrips.handoverNote,
        })
        .from(s.deliveryTrips)
        .innerJoin(s.users, eq(s.users.id, s.deliveryTrips.courierId))
        .where(
          and(
            eq(s.deliveryTrips.cashHandedOver, true),
            gte(s.deliveryTrips.handedOverAt, r.start),
            lt(s.deliveryTrips.handedOverAt, r.end),
          ),
        )
        .orderBy(asc(s.deliveryTrips.handedOverAt));
      const data = rows.map((x) => {
        const expected = x.expected;
        const counted = x.counted ?? expected;
        return [
          x.at ? tashkentDateTime(x.at) : '',
          x.courier,
          expected,
          counted,
          counted - expected,
          x.note ?? '',
        ];
      });
      return {
        title: 'Kuryerlardan naqd',
        subtitle: sub,
        columns: [
          { title: 'Vaqt', width: 1.3, xw: 18 },
          { title: 'Kuryer', width: 1.8, xw: 22 },
          { title: 'Kutilgan', width: 1.3, align: 'right', xw: 14 },
          { title: 'Qabul', width: 1.3, align: 'right', xw: 14 },
          { title: 'Farq', width: 1.1, align: 'right', xw: 12 },
          { title: 'Izoh', width: 1.6, xw: 24 },
        ],
        rows: data,
        totals: [
          'Jami',
          '',
          data.reduce((a, x) => a + Number(x[2]), 0),
          data.reduce((a, x) => a + Number(x[3]), 0),
          data.reduce((a, x) => a + Number(x[4]), 0),
          '',
        ],
        fileName: file('kuryer-naqd'),
      };
    }
    case 'profit': {
      const p = await profit(db, r);
      return {
        title: 'Foyda',
        subtitle: sub,
        fields: [
          ['Tushum', formatMoney(p.revenue)],
          ['Tannarx', p.cost === null ? 'kiritilmagan' : formatMoney(p.cost)],
          ['Xarajatlar', formatMoney(p.expenses)],
          ['Sof foyda', p.net === null ? '—' : formatMoney(p.net)],
        ],
        columns: [
          { title: 'Mahsulot', width: 2.6, xw: 30 },
          { title: 'Yashik', width: 0.9, xw: 10 },
          { title: 'Tushum', width: 1.5, align: 'right', xw: 16 },
          { title: 'Tannarx', width: 1.5, align: 'right', xw: 16 },
          { title: 'Marja', width: 1.5, align: 'right', xw: 16 },
        ],
        rows: p.byProduct.map((x) => [
          `${x.name} (${x.flavor})`,
          x.packs,
          x.revenue,
          x.cost,
          x.margin,
        ]),
        ...(p.costMissing.length > 0
          ? {
              notes: [
                `Tannarx kiritilmagan: ${p.costMissing.map((m) => m.name).join(', ')} — foyda hisoblanmadi.`,
              ],
            }
          : {}),
        fileName: file('foyda'),
      };
    }
  }
}
