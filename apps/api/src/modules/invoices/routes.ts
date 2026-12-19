import {
  bonusReportQuerySchema,
  bonusReportSchema,
  invoiceListQuerySchema,
  invoiceListSchema,
  invoiceRegisterQuerySchema,
  invoiceRegisterSchema,
} from '@barff/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { AppError } from '../../lib/errors';
import { renderTablePdf } from '../../lib/table-pdf';
import { XLSX_CONTENT_TYPE, renderXlsx } from '../../lib/xlsx';
import { requireRole } from '../../plugins/auth';
import { companyRequisites } from '../warehouse/service';
import * as svc from './service';

/** B77: nakladnoylar — ro'yxat/qidirish (nakladnoyni ko'ra oladiganlar) va reestr (rahbariyat). */

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

function sendFile(reply: FastifyReply, data: Uint8Array, contentType: string, fileName: string) {
  return reply
    .header('content-type', contentType)
    .header('content-disposition', `attachment; filename="${fileName}"`)
    .header('cache-control', 'private, no-store')
    .send(Buffer.from(data));
}

const tags = ['invoices'];

export const invoiceRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.get(
    '/invoices',
    {
      preHandler: requireRole(
        'ADMIN',
        'MANAGER',
        'ACCOUNTANT',
        'OWNER',
        'WAREHOUSE',
        'COURIER',
        'AGENT',
      ),
      schema: {
        tags,
        summary: 'Nakladnoylar: ro‘yxat va qidirish (raqam, magazin, buyurtma raqami)',
        querystring: invoiceListQuerySchema,
        response: { 200: invoiceListSchema },
      },
    },
    async (req) => svc.listInvoices(db(req), authOf(req), req.query),
  );

  app.get(
    '/invoices/register',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'ACCOUNTANT', 'OWNER'),
      schema: {
        tags,
        summary: 'Nakladnoylar reestri (davr): `format=json`, `xlsx` yoki `pdf`',
        querystring: invoiceRegisterQuerySchema,
      },
    },
    async (req, reply) => {
      const r = await svc.invoiceRegister(db(req), req.query);
      if (req.query.format === 'json') return invoiceRegisterSchema.parse(r);
      const period = svc.registerPeriod(r);
      const file = `nakladnoy-reestr-${r.from}${r.from === r.to ? '' : `_${r.to}`}`;
      if (req.query.format === 'xlsx') {
        const blank = ['', '', '', '', '', ''] as const;
        const data = renderXlsx({
          name: 'Reestr',
          preface: [
            `Nakladnoylar reestri · ${period}`,
            `Nakladnoy: ${String(r.totals.invoices)} · magazin: ${String(r.totals.shops)} · ${String(r.totals.packs)} blok · ${svc.formatMoney(r.totals.sum)}`,
          ],
          header: ['№', 'Sana', 'Magazin', 'Agent', 'Blok', 'Summa (so‘m)'],
          rows: [
            ...r.invoices.map((i) => [
              i.invoiceNo,
              i.createdAt.slice(0, 10),
              i.shopName,
              i.agentName ?? '',
              i.packs,
              i.total,
            ]),
            ['', '', 'JAMI', '', r.totals.packs, r.totals.sum],
            [...blank],
            ['', 'Mahsulot bo‘yicha', '', '', 'Blok', 'Summa (so‘m)'],
            ...r.products.map((p, n) => [
              n + 1,
              svc.productLabel(p),
              p.loose > 0 ? `+${String(p.loose)} dona` : '',
              p.bonusPacks > 0 ? `bonus ${String(p.bonusPacks)} blok` : '',
              p.packs,
              p.sum,
            ]),
          ],
          widths: [8, 30, 30, 22, 10, 16],
        });
        return sendFile(reply, data, XLSX_CONTENT_TYPE, `${file}.xlsx`);
      }
      const requisites = await companyRequisites(db(req));
      const pdf = await renderTablePdf({
        title: 'NAKLADNOYLAR REESTRI',
        subtitle: period,
        company: requisites.name,
        fields: [
          ['Nakladnoylar', String(r.totals.invoices)],
          ['Magazinlar', String(r.totals.shops)],
          ['Jami blok', String(r.totals.packs)],
          ['Jami summa', svc.formatMoney(r.totals.sum)],
        ],
        columns: [
          { title: '№', width: 0.9 },
          { title: 'Sana', width: 1.5 },
          { title: 'Magazin', width: 3.6 },
          { title: 'Agent', width: 2.2 },
          { title: 'Blok', width: 1, align: 'right' },
          { title: 'Summa', width: 2, align: 'right' },
        ],
        rows: r.invoices.map((i) => [
          String(i.invoiceNo),
          i.createdAt.slice(0, 10).split('-').reverse().join('.'),
          i.shopName,
          i.agentName ?? '',
          String(i.packs),
          svc.formatMoney(i.total, false),
        ]),
        totals: ['', '', 'JAMI', '', String(r.totals.packs), svc.formatMoney(r.totals.sum, false)],
        notes: [
          'Mahsulot bo‘yicha:',
          ...r.products.map(
            (p, n) =>
              `${String(n + 1)}. ${svc.productLabel(p)} — ${svc.packsLabel(p.packs, p.loose)}${p.bonusPacks > 0 ? ` (+${String(p.bonusPacks)} bonus)` : ''} — ${svc.formatMoney(p.sum)}`,
          ),
        ],
        signatures: ['Tuzdi: F.I.Sh., imzo', 'Qabul qildi (direktor): F.I.Sh., imzo'],
      });
      return sendFile(reply, pdf, 'application/pdf', `${file}.pdf`);
    },
  );

  // B89: berilgan bonuslar reestri (oy oxirida jami bonus bloklar) — rahbariyat.
  app.get(
    '/bonuses',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'ACCOUNTANT', 'OWNER'),
      schema: {
        tags,
        summary: 'Berilgan bonuslar (davr): `format=json`, `xlsx` yoki `pdf`',
        querystring: bonusReportQuerySchema,
      },
    },
    async (req, reply) => {
      const r = await svc.bonusReport(db(req), req.query);
      if (req.query.format === 'json') return bonusReportSchema.parse(r);
      const period = svc.registerPeriod(r);
      const file = `bonus-reestr-${r.from}${r.from === r.to ? '' : `_${r.to}`}`;
      const label = (l: { name: string; volumeMl: number; measureUnit: 'ml' | 'g' }) =>
        svc.productLabel({ ...l, productId: '', packs: 0, loose: 0, bonusPacks: 0, sum: 0 });
      const linesText = (o: (typeof r.orders)[number]) =>
        o.lines.map((l) => `${label(l)} — ${String(l.packs)}`).join('; ');
      const no = (o: (typeof r.orders)[number]) =>
        o.invoiceNo != null ? String(o.invoiceNo) : o.number;
      if (req.query.format === 'xlsx') {
        const data = renderXlsx({
          name: 'Bonuslar',
          preface: [
            `Berilgan bonuslar · ${period}`,
            `Buyurtma: ${String(r.totals.orders)} · magazin: ${String(r.totals.shops)} · ${String(r.totals.packs)} blok bonus`,
          ],
          header: ['№', 'Sana', 'Magazin', 'Agent', 'Bonus mahsulot', 'Blok'],
          rows: [
            ...r.orders.map((o) => [
              no(o),
              o.createdAt.slice(0, 10),
              o.shopName,
              o.agentName ?? '',
              linesText(o),
              o.packs,
            ]),
            ['', '', 'JAMI', '', '', r.totals.packs],
            ['', '', '', '', '', ''],
            ['', 'Mahsulot bo‘yicha', '', 'Buyurtma', '', 'Blok'],
            ...r.products.map((p, n) => [n + 1, label(p), '', p.orders, '', p.packs]),
          ],
          widths: [10, 14, 30, 22, 44, 10],
        });
        return sendFile(reply, data, XLSX_CONTENT_TYPE, `${file}.xlsx`);
      }
      const requisites = await companyRequisites(db(req));
      const pdf = await renderTablePdf({
        title: 'BERILGAN BONUSLAR REESTRI',
        subtitle: period,
        company: requisites.name,
        fields: [
          ['Buyurtmalar', String(r.totals.orders)],
          ['Magazinlar', String(r.totals.shops)],
          ['Jami bonus', `${String(r.totals.packs)} blok`],
        ],
        columns: [
          { title: '№', width: 1.1 },
          { title: 'Sana', width: 1.5 },
          { title: 'Magazin', width: 2.8 },
          { title: 'Agent', width: 1.9 },
          { title: 'Bonus mahsulot', width: 3.6 },
          { title: 'Blok', width: 0.9, align: 'right' },
        ],
        rows: r.orders.map((o) => [
          no(o),
          o.createdAt.slice(0, 10).split('-').reverse().join('.'),
          o.shopName,
          o.agentName ?? '',
          linesText(o),
          String(o.packs),
        ]),
        totals: ['', '', 'JAMI', '', '', String(r.totals.packs)],
        notes: [
          'Mahsulot bo‘yicha:',
          ...r.products.map(
            (p, n) =>
              `${String(n + 1)}. ${label(p)} — ${String(p.packs)} blok (${String(p.orders)} buyurtma)`,
          ),
        ],
        signatures: ['Tuzdi: F.I.Sh., imzo', 'Qabul qildi (direktor): F.I.Sh., imzo'],
      });
      return sendFile(reply, pdf, 'application/pdf', `${file}.pdf`);
    },
  );

  done();
};
