import {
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

  done();
};
