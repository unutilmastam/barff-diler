import {
  shortageReportInputSchema,
  shortageReportListSchema,
  shortageReportSchema,
  shortageReportsQuerySchema,
  PACKED_PHOTO_MAX_BYTES,
  companyRequisitesSchema,
  pickListQuerySchema,
  pickListSchema,
  shopImageResponseSchema,
  stockListSchema,
  stockMovementInputSchema,
  stockMovementListSchema,
  stockMovementsQuerySchema,
  stockQuerySchema,
  stockRowSchema,
  ulidSchema,
  warehouseCourierListSchema,
  warehouseOrderDetailSchema,
  warehouseQueueQuerySchema,
  warehouseQueueSchema,
  warehouseSentListSchema,
  warehouseSentQuerySchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod, ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { imageUrl, PHOTO_CONTENT_TYPES, type PackedPhotoStore } from '../../lib/files';
import { invoiceLabel, renderInvoicePdf } from '../../lib/invoice-pdf';
import { requireRole } from '../../plugins/auth';
import * as svc from './service';
import * as shortage from './shortage';

/** Ombor (B12; docs/04 "Ombor", docs/06 Ombor). */

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

/** Ombor ekranlarini ko'ruvchilar. */
const WH_VIEW = ['WAREHOUSE', 'ADMIN', 'MANAGER', 'OWNER'] as const;
/** Qoldiqni o'zgartiruvchilar (kirim, tuzatish). */
const STOCK_EDIT = ['WAREHOUSE', 'ADMIN'] as const;
const idParams = z.object({ id: ulidSchema });

export interface WarehouseRoutesOptions {
  packedPhotos: PackedPhotoStore;
}

export const warehouseRoutes: FastifyPluginCallbackZod<WarehouseRoutesOptions> = (
  app,
  opts,
  done,
) => {
  app.get(
    '/warehouse/queue',
    {
      preHandler: requireRole(...WH_VIEW),
      schema: {
        tags: ['warehouse'],
        summary:
          'Ombor navbati: NEW (admin tasdig‘i majburiy bo‘lmasa), CONFIRMED, PICKING, PICK_ISSUE, READY, ASSIGNED, FAILED — eng shoshilinchi tepada',
        querystring: warehouseQueueQuerySchema,
        response: { 200: warehouseQueueSchema },
      },
    },
    async (req) => svc.warehouseQueue(db(req), authOf(req), req.query),
  );

  app.get(
    '/warehouse/orders/:id',
    {
      preHandler: requireRole(...WH_VIEW),
      schema: {
        tags: ['warehouse'],
        summary: 'Yig‘ish varag‘i: qatorlar (javon joyi, qoldiq, picked_qty), izoh, rasm, tarix',
        params: idParams,
        response: { 200: warehouseOrderDetailSchema },
      },
    },
    async (req) => svc.warehouseOrder(db(req), authOf(req), req.params.id),
  );

  app.get(
    '/warehouse/sent',
    {
      preHandler: requireRole(...WH_VIEW),
      schema: {
        tags: ['warehouse'],
        summary:
          'B51: yuborilganlar — kuryerdagi (berildi, qabul, yo‘lda), yetkazilgan, muammoli; kuryer va dalil belgisi',
        querystring: warehouseSentQuerySchema,
        response: { 200: warehouseSentListSchema },
      },
    },
    async (req) => svc.warehouseSent(db(req), req.query),
  );

  /* -------------------------------------------------------------- B52: kamomad xabari */

  app.post(
    '/warehouse/shortage-reports',
    {
      preHandler: requireRole('WAREHOUSE', 'ADMIN', 'MANAGER'),
      schema: {
        tags: ['warehouse'],
        summary: 'B52: ombor kamomadi haqida adminga xabar (mahsulot + blok, izoh)',
        body: shortageReportInputSchema,
        response: { 201: shortageReportSchema },
      },
    },
    async (req, reply) =>
      reply.code(201).send(await shortage.createShortageReport(db(req), authOf(req), req.body)),
  );

  app.get(
    '/warehouse/shortage-reports',
    {
      preHandler: requireRole(...WH_VIEW),
      schema: {
        tags: ['warehouse'],
        summary: 'B52: kamomad xabarlari (eng yangisi tepada), ko‘rilmaganlar soni',
        querystring: shortageReportsQuerySchema,
        response: { 200: shortageReportListSchema },
      },
    },
    async (req) => shortage.shortageReports(db(req), req.query),
  );

  app.post(
    '/warehouse/shortage-reports/:id/seen',
    {
      preHandler: requireRole('ADMIN', 'MANAGER'),
      schema: {
        tags: ['warehouse'],
        summary: 'B52: admin kamomad xabarini ko‘rdi',
        params: idParams,
        response: { 200: shortageReportSchema },
      },
    },
    async (req) => shortage.markShortageSeen(db(req), authOf(req), req.params.id),
  );

  app.get(
    '/warehouse/pick-list',
    {
      preHandler: requireRole(...WH_VIEW),
      schema: {
        tags: ['warehouse'],
        summary: 'Kunlik jami: qaysi mahsulotdan nechta blok (hali yig‘ilmagan buyurtmalar)',
        querystring: pickListQuerySchema,
        response: { 200: pickListSchema },
      },
    },
    async (req) => svc.pickList(db(req), req.query),
  );

  app.get(
    '/warehouse/couriers',
    {
      preHandler: requireRole('WAREHOUSE', 'ADMIN', 'MANAGER'),
      schema: {
        tags: ['warehouse'],
        summary: 'Kuryerlar: holat, hozirgi yuklama, bugun yetkazilgan (bo‘shlar tepada)',
        response: { 200: warehouseCourierListSchema },
      },
    },
    async (req) => ({ items: await svc.warehouseCouriers(db(req)) }),
  );

  app.get(
    '/orders/:id/invoice.pdf',
    {
      // B44: kuryer va agent ham (faqat o'z buyurtmasi — service.invoiceData).
      preHandler: requireRole(
        'WAREHOUSE',
        'ADMIN',
        'MANAGER',
        'ACCOUNTANT',
        'OWNER',
        'COURIER',
        'AGENT',
      ),
      schema: { tags: ['warehouse'], summary: 'Nakladnoy (PDF, A4)', params: idParams },
    },
    async (req, reply) => {
      const data = await svc.invoiceData(db(req), authOf(req), req.params.id);
      const pdf = await renderInvoicePdf(data);
      return reply
        .header('content-type', 'application/pdf')
        .header('content-disposition', `inline; filename="nakladnoy-${invoiceLabel(data)}.pdf"`)
        .header('cache-control', 'private, no-store')
        .send(Buffer.from(pdf));
    },
  );

  // B89: bonus nakladnoyi — faqat bonus qatorlari (asosiy nakladnoyda bonus yo'q).
  app.get(
    '/orders/:id/bonus-invoice.pdf',
    {
      preHandler: requireRole(
        'WAREHOUSE',
        'ADMIN',
        'MANAGER',
        'ACCOUNTANT',
        'OWNER',
        'COURIER',
        'AGENT',
      ),
      schema: { tags: ['warehouse'], summary: 'Bonus nakladnoy (PDF, A4)', params: idParams },
    },
    async (req, reply) => {
      const data = await svc.invoiceData(db(req), authOf(req), req.params.id, { bonus: true });
      const pdf = await renderInvoicePdf(data);
      return reply
        .header('content-type', 'application/pdf')
        .header(
          'content-disposition',
          `inline; filename="bonus-nakladnoy-${invoiceLabel(data)}.pdf"`,
        )
        .header('cache-control', 'private, no-store')
        .send(Buffer.from(pdf));
    },
  );

  /* -------------------------------------------------------------- qoldiq */

  app.get(
    '/stock',
    {
      preHandler: requireRole(...WH_VIEW),
      schema: {
        tags: ['warehouse'],
        summary:
          'Qoldiq: on_hand / reserved / available, min daraja, javon joyi (`?low=true` — kamlar)',
        querystring: stockQuerySchema,
        response: { 200: stockListSchema },
      },
    },
    async (req) => svc.stockList(db(req), req.query),
  );

  app.get(
    '/stock/movements',
    {
      preHandler: requireRole(...WH_VIEW),
      schema: {
        tags: ['warehouse'],
        summary: 'Qoldiq harakatlari tarixi (kirim, tuzatish, band, chiqim)',
        querystring: stockMovementsQuerySchema,
        response: { 200: stockMovementListSchema },
      },
    },
    async (req) => svc.stockMovements(db(req), req.query),
  );

  app.post(
    '/stock/movements',
    {
      preHandler: requireRole(...STOCK_EDIT),
      schema: {
        tags: ['warehouse'],
        summary:
          'Kirim (IN, > 0) yoki tuzatish (ADJUST, ±, sabab majburiy). on_hand manfiy bo‘lmaydi',
        body: stockMovementInputSchema,
        response: { 201: stockRowSchema },
      },
      config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
    },
    async (req, reply) =>
      reply.status(201).send(await svc.addStockMovement(db(req), authOf(req), req.body)),
  );

  /* -------------------------------------------------------------- rekvizitlar */

  app.get(
    '/admin/settings/requisites',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'OWNER'),
      schema: {
        tags: ['admin'],
        summary: 'Kompaniya rekvizitlari (nakladnoy sarlavhasi)',
        response: { 200: companyRequisitesSchema },
      },
    },
    async (req) => svc.companyRequisites(db(req)),
  );

  app.put(
    '/admin/settings/requisites',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['admin'],
        summary: 'Kompaniya rekvizitlarini saqlash',
        body: companyRequisitesSchema,
        response: { 200: companyRequisitesSchema },
      },
    },
    async (req) => svc.saveCompanyRequisites(db(req), req.body),
  );

  /* -------------------------------------------------------------- tayyor yuk rasmi */

  app.get(
    '/files/packed/:name',
    {
      schema: {
        tags: ['warehouse'],
        summary: 'Tayyor yuk rasmi (WebP, nom — ULID)',
        params: z.object({ name: z.string().max(40) }),
      },
    },
    async (req, reply) => {
      const file = await opts.packedPhotos.read(req.params.name);
      if (!file) throw AppError.notFound('Rasm topilmadi');
      return reply
        .header('content-type', file.contentType)
        .header('cache-control', 'private, max-age=31536000, immutable')
        .header('x-content-type-options', 'nosniff')
        .send(file.data);
    },
  );

  app.register((scope, _o, next) => {
    const up = scope.withTypeProvider<ZodTypeProvider>();
    up.addContentTypeParser(
      [...PHOTO_CONTENT_TYPES],
      { parseAs: 'buffer', bodyLimit: PACKED_PHOTO_MAX_BYTES },
      (_req, body, cb) => {
        cb(null, body);
      },
    );
    up.post(
      '/warehouse/packed-photos',
      {
        preHandler: requireRole('WAREHOUSE'),
        bodyLimit: PACKED_PHOTO_MAX_BYTES,
        schema: {
          tags: ['warehouse'],
          summary:
            'Tayyor yuk rasmi (WebP/JPEG/PNG, ≤ 2 MB; brauzer siqadi). Kalit → transition READY `photoKey`',
          response: { 201: shopImageResponseSchema },
        },
        config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      },
      async (req, reply) => {
        const body: unknown = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          throw AppError.badRequest('Rasm fayli yuborilmadi');
        }
        const saved = await opts.packedPhotos.save(body);
        if (!saved) throw AppError.badRequest('Faqat rasm (WebP, JPEG, PNG)');
        return reply.status(201).send({ key: saved.key, url: imageUrl(saved.key) });
      },
    );
    next();
  });

  done();
};
