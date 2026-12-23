import { agentCashQuerySchema, agentCashSchema } from '@barff/shared/agent-cash';
import { agentCash } from './agent-cash';
import {
  STATS_PERIODS,
  adminOrderDetailSchema,
  docManifestQuerySchema,
  docManifestSchema,
  adminOrderListSchema,
  adminOrderNoteSchema,
  adminOrdersQuerySchema,
  orderFlowSettingsSchema,
  scheduleSettingsSchema,
  bonusRuleSchema,
  discountRuleSchema,
  orderForceStatusSchema,
  agentConfigSchema,
  agentHomeSchema,
  agentOrdersQuerySchema,
  agentStatsSchema,
  frequentProductsSchema,
  orderCreateSchema,
  ledgerOrderCreateSchema,
  orderDetailSchema,
  orderRescheduleSchema,
  orderListSchema,
  failedOrderListSchema,
  orderTransitionSchema,
  orderUpdateSchema,
  publicReceiptSchema,
  receiptCodeSchema,
  receiptCreateSchema,
  receiptPrintedSchema,
  receiptSchema,
  receiptSettingsPatchSchema,
  receiptSettingsSchema,
  shopSyncQuerySchema,
  syncSchema,
  ulidSchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import type { PackedPhotoStore, ProofPhotoStore, SignatureStore } from '../../lib/files';
import { requireRole } from '../../plugins/auth';
import * as admin from './admin';
import * as agent from './agent';
import * as documents from './documents';
import * as receipts from './receipts';
import * as svc from './service';
import { listFailedOrders } from './failed';

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

/** Buyurtma oluvchilar: diler va boshqaruv (docs/02). */
const ORDER_TAKE = ['AGENT', 'ADMIN', 'MANAGER'] as const;
/** Buyurtmani ko'ruvchilar (har biri o'z doirasida — `scopedOrders`). */
const ORDER_VIEW = [
  'AGENT',
  'ADMIN',
  'MANAGER',
  'ACCOUNTANT',
  'OWNER',
  'WAREHOUSE',
  'COURIER',
] as const;

const idParams = z.object({ id: ulidSchema });

/** Optimistik bloklash: `If-Match: 3` yoki `If-Match: "3"` (docs/04). */
const ifMatchHeaders = z.object({ 'if-match': z.string().max(20).optional() });
function versionFrom(header: string | undefined, body: number | undefined): number | undefined {
  if (header === undefined) return body;
  const v = Number(header.replace(/^W\//, '').replace(/"/g, '').trim());
  if (!Number.isInteger(v) || v < 1) throw AppError.badRequest('If-Match: versiya raqami kerak');
  if (body !== undefined && body !== v) throw AppError.badRequest('If-Match va version mos emas');
  return v;
}
const ADMIN_VIEW = ['ADMIN', 'MANAGER', 'OWNER'] as const;
const nearQuery = z
  .object({
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
  })
  .refine((q) => (q.lat === undefined) === (q.lng === undefined), {
    error: 'lat va lng birga beriladi',
  });

/** docs/13 §11: /orders, /agent/*, /sync, cheklar (docs/14 §5). */
export interface OrderRoutesOptions {
  /** Tayyor yuk rasmi (B12): READY `photoKey` tekshiruvi. */
  packedPhotos?: PackedPhotoStore;
  /** Kuryer dalillari (B14): DELIVERED `proofPhotoKey` / `signatureKey`. */
  proofPhotos?: ProofPhotoStore;
  signatures?: SignatureStore;
}

export const orderRoutes: FastifyPluginCallbackZod<OrderRoutesOptions> = (app, opts, done) => {
  /* -------------------------------------------------------------- buyurtmalar */

  app.post(
    '/orders',
    {
      preHandler: requireRole(...ORDER_TAKE),
      schema: {
        tags: ['orders'],
        summary:
          'Buyurtma yaratish. `Idempotency-Key` (= clientId): takror yuborilsa o‘sha buyurtma 200 bilan qaytadi',
        headers: z.object({ 'idempotency-key': z.string().max(64).optional() }),
        body: orderCreateSchema,
        response: { 200: orderDetailSchema, 201: orderDetailSchema },
      },
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const key = req.headers['idempotency-key'];
      if (key !== undefined && key !== req.body.clientId) {
        throw AppError.badRequest('Idempotency-Key clientId bilan bir xil bo‘lishi kerak');
      }
      const { order, created } = await svc.createOrder(db(req), authOf(req), req.body);
      return reply.code(created ? 201 : 200).send(order);
    },
  );

  app.post(
    '/orders/ledger',
    {
      preHandler: requireRole('AGENT'),
      schema: {
        tags: ['orders'],
        summary:
          'B71: daftardagi eski savdoni kiritish (faqat AGENT) — darhol yetkazilgan, `source = LEDGER`',
        body: ledgerOrderCreateSchema,
        response: { 200: orderDetailSchema, 201: orderDetailSchema },
      },
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const { order, created } = await svc.createLedgerOrder(
        db(req),
        authOf(req),
        req.body,
        new Date(),
        req.ip,
      );
      return reply.code(created ? 201 : 200).send(order);
    },
  );

  app.get(
    '/orders/failed',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'AGENT', 'WAREHOUSE'),
      schema: {
        tags: ['orders'],
        summary:
          'B100: yetkazilmaganlar — sabab, kuryer izohi, sana (agent — faqat o‘z buyurtmalari)',
        response: { 200: failedOrderListSchema },
      },
    },
    async (req) => ({ items: await listFailedOrders(db(req), authOf(req)) }),
  );

  app.get(
    '/orders/:id',
    {
      preHandler: requireRole(...ORDER_VIEW),
      schema: {
        tags: ['orders'],
        summary: 'Buyurtma: tarkib, timeline (order_events), ruxsat etilgan o‘tishlar',
        params: idParams,
        response: { 200: orderDetailSchema },
      },
    },
    async (req) => svc.getOrder(db(req), authOf(req), req.params.id),
  );

  app.patch(
    '/orders/:id',
    {
      preHandler: requireRole(...ORDER_TAKE),
      schema: {
        tags: ['orders'],
        summary:
          'Tahrirlash: diler — o‘zinikini NEW da; ADMIN/MANAGER — istalgan faol buyurtmani (qoldiq qayta band qilinadi). `version` yoki If-Match',
        params: idParams,
        headers: ifMatchHeaders,
        body: orderUpdateSchema,
        response: { 200: orderDetailSchema },
      },
    },
    async (req) =>
      svc.updateOrder(db(req), authOf(req), req.params.id, {
        ...req.body,
        version: versionFrom(req.headers['if-match'], req.body.version) ?? req.body.version,
      }),
  );

  app.post(
    '/orders/:id/reschedule',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'AGENT'),
      schema: {
        tags: ['orders'],
        summary:
          'B101: yetkazilmagan (FAILED) buyurtmani yangi kunga qayta yuborish — holat o‘zgarmaydi, keyin ombor «Tayyor» bosadi. AGENT — faqat o‘z buyurtmasi',
        params: idParams,
        headers: ifMatchHeaders,
        body: orderRescheduleSchema,
        response: { 200: orderDetailSchema },
      },
    },
    async (req) => {
      const version = versionFrom(req.headers['if-match'], req.body.version);
      return svc.rescheduleOrder(db(req), authOf(req), req.params.id, {
        deliveryDate: req.body.deliveryDate,
        ...(version !== undefined ? { version } : {}),
      });
    },
  );

  app.post(
    '/orders/:id/transition',
    {
      preHandler: requireRole(...ORDER_TAKE, 'WAREHOUSE', 'COURIER'),
      schema: {
        tags: ['orders'],
        summary:
          'Yagona holat o‘zgartirish yo‘li (order-machine). Tranzaksiya: buyurtma FOR UPDATE, If-Match/version, qoldiq band/bo‘shatish, order_events. Qoldiq yetmasa 409 STOCK_NOT_ENOUGH (ADMIN/MANAGER: allowShortage)',
        params: idParams,
        headers: ifMatchHeaders,
        body: orderTransitionSchema,
        response: { 200: orderDetailSchema },
      },
    },
    async (req) => {
      const version = versionFrom(req.headers['if-match'], req.body.version);
      return svc.transitionOrder(
        db(req),
        authOf(req),
        req.params.id,
        { ...req.body, ...(version !== undefined ? { version } : {}) },
        (key) => opts.packedPhotos?.exists(key) ?? false,
        {
          proofExists: (key) => opts.proofPhotos?.exists(key) ?? false,
          signatureExists: (key) => opts.signatures?.exists(key) ?? false,
        },
      );
    },
  );

  app.post(
    '/orders/:id/force-status',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['orders'],
        summary:
          'Majburiy holat tuzatish — faqat ADMIN, sabab majburiy, audit_logs ga yoziladi (holat mashinasidan tashqari)',
        params: idParams,
        body: orderForceStatusSchema,
        response: { 200: orderDetailSchema },
      },
    },
    async (req) => svc.forceOrderStatus(db(req), authOf(req), req.params.id, req.body, req.ip),
  );

  /* -------------------------------------------------------------- admin nazorati (B11) */

  app.get(
    '/admin/orders',
    {
      preHandler: requireRole(...ADMIN_VIEW),
      schema: {
        tags: ['admin'],
        summary: 'Kanban/jadval: filtrlar (holat, sana, diler, kuryer, to‘lov), qidiruv',
        querystring: adminOrdersQuerySchema,
        response: { 200: adminOrderListSchema },
      },
    },
    async (req) => admin.adminOrders(db(req), req.query),
  );

  app.get(
    '/admin/orders/:id',
    {
      preHandler: requireRole(...ADMIN_VIEW),
      schema: {
        tags: ['admin'],
        summary: 'Tafsilot: magazin qarzi/limiti, diler, magazindan uzoqlik, qator qoldig‘i',
        params: idParams,
        response: { 200: adminOrderDetailSchema },
      },
    },
    async (req) => admin.adminOrderDetail(db(req), authOf(req), req.params.id),
  );

  app.patch(
    '/admin/orders/:id/note',
    {
      preHandler: requireRole('ADMIN', 'MANAGER'),
      schema: {
        tags: ['admin'],
        summary: 'Ichki izoh (dilerga ko‘rinmaydi)',
        params: idParams,
        body: adminOrderNoteSchema,
      },
    },
    async (req, reply) => {
      await admin.setAdminNote(db(req), authOf(req), req.params.id, req.body.note);
      return reply.code(204).send();
    },
  );

  /* -------------------------------------------------------------- diler */

  app.get(
    '/agent/config',
    {
      preHandler: requireRole(...ORDER_TAKE),
      schema: {
        tags: ['agent'],
        summary: 'Yetkazish oynalari, cutoff, minimal summa, chek, offline narx siyosati',
        response: { 200: agentConfigSchema },
      },
    },
    async (req) => svc.agentConfig(db(req)),
  );

  app.get(
    '/agent/cash',
    {
      preHandler: requireRole('AGENT'),
      schema: {
        tags: ['agent'],
        summary:
          'B102: «Naqd» kartasi — agent sotuvlaridan olingan pul (naqd / o‘tkazma), davr: day | yesterday | week (7 kun) | month (30 kun) | all | date (+date=YYYY-MM-DD)',
        querystring: agentCashQuerySchema,
        response: { 200: agentCashSchema },
      },
    },
    async (req) => agentCash(db(req), authOf(req), req.query.period, new Date(), req.query.date),
  );

  app.get(
    '/agent/home',
    {
      preHandler: requireRole('AGENT'),
      schema: {
        tags: ['agent'],
        summary: 'Bosh ekran: bugun, faol buyurtmalar, yaqin magazinlar (`?lat&lng`)',
        querystring: nearQuery,
        response: { 200: agentHomeSchema },
      },
    },
    async (req) => {
      const { lat, lng } = req.query;
      return agent.agentHome(
        db(req),
        authOf(req),
        lat !== undefined && lng !== undefined ? { lat, lng } : undefined,
      );
    },
  );

  app.get(
    '/agent/orders',
    {
      preHandler: requireRole('AGENT'),
      schema: {
        tags: ['agent'],
        summary: 'Buyurtmalarim: `?tab=today|active|all&shopId=&status=&page=`',
        querystring: agentOrdersQuerySchema,
        response: { 200: orderListSchema },
      },
    },
    async (req) => agent.agentOrders(db(req), authOf(req), req.query),
  );

  app.get(
    '/agent/stats',
    {
      preHandler: requireRole('AGENT'),
      schema: {
        tags: ['agent'],
        summary: 'Statistika: `?period=day|week|month`',
        querystring: z.object({ period: z.enum(STATS_PERIODS).default('day') }),
        response: { 200: agentStatsSchema },
      },
    },
    async (req) => agent.agentStats(db(req), authOf(req), req.query.period),
  );

  app.get(
    '/shops/:id/frequent-products',
    {
      preHandler: requireRole(...ORDER_TAKE),
      schema: {
        tags: ['agent'],
        summary: 'Magazin ko‘p oladigan mahsulotlar (90 kun) va oxirgi buyurtma ("Takrorlash")',
        params: idParams,
        response: { 200: frequentProductsSchema },
      },
    },
    async (req) => agent.frequentProducts(db(req), authOf(req), req.params.id),
  );

  app.get(
    '/sync',
    {
      preHandler: requireRole('AGENT'),
      schema: {
        tags: ['agent'],
        summary: 'Offline kesh: `since` dan keyin o‘zgargan magazinlar, buyurtmalar, sozlamalar',
        querystring: shopSyncQuerySchema,
        response: { 200: syncSchema },
      },
    },
    async (req) =>
      agent.sync(db(req), authOf(req), req.query.since ? new Date(req.query.since) : undefined),
  );

  /* -------------------------------------------------------------- cheklar (docs/14) */

  app.post(
    '/orders/:id/receipts',
    {
      preHandler: requireRole(...ORDER_TAKE, 'COURIER'),
      schema: {
        tags: ['receipts'],
        summary: 'Chek yaratish (snapshot). Buyurtma o‘zgarmagan bo‘lsa — mavjud chek 200',
        params: idParams,
        body: receiptCreateSchema,
        response: { 200: receiptSchema, 201: receiptSchema },
      },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const { receipt, created } = await receipts.createReceipt(
        db(req),
        authOf(req),
        req.params.id,
        req.body.kind,
      );
      return reply.code(created ? 201 : 200).send(receipt);
    },
  );

  app.get(
    '/orders/:id/receipts',
    {
      preHandler: requireRole(...ORDER_VIEW),
      schema: {
        tags: ['receipts'],
        summary: 'Buyurtma cheklari',
        params: idParams,
        response: { 200: z.array(receiptSchema) },
      },
    },
    async (req) => receipts.listReceipts(db(req), authOf(req), req.params.id),
  );

  app.get(
    '/documents/manifest',
    {
      preHandler: requireRole(...ORDER_VIEW),
      schema: {
        tags: ['receipts'],
        summary: 'B63: hujjatlar arxivi manifesti (kompyuterda avtomatik saqlash)',
        querystring: docManifestQuerySchema,
        response: { 200: docManifestSchema },
      },
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    },
    async (req) => documents.documentManifest(db(req), authOf(req), req.query),
  );

  app.post(
    '/receipts/:id/printed',
    {
      preHandler: requireRole(...ORDER_TAKE, 'COURIER'),
      schema: {
        tags: ['receipts'],
        summary: 'Chek berilganini qayd etish (usul: rasm, havola, printer, PDF)',
        params: idParams,
        body: receiptPrintedSchema,
        response: { 204: z.null() },
      },
    },
    async (req, reply) => {
      await receipts.markPrinted(db(req), authOf(req), req.params.id, req.body.method);
      return reply.code(204).send(null);
    },
  );

  app.get(
    '/public/receipts/:code',
    {
      schema: {
        tags: ['receipts'],
        summary: 'Ommaviy chek (`/c/:code`) — kirishsiz, faqat chek va holat',
        params: z.object({ code: receiptCodeSchema }),
        response: { 200: publicReceiptSchema },
      },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      void reply.header('cache-control', 'no-store');
      void reply.header('x-robots-tag', 'noindex');
      return receipts.publicReceipt(db(req), req.params.code);
    },
  );

  app.get(
    '/admin/settings/receipts',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'OWNER'),
      schema: {
        tags: ['receipts'],
        summary: 'Chek sozlamalari (docs/14 §5)',
        response: { 200: receiptSettingsSchema },
      },
    },
    async (req) => receipts.getReceiptSettings(db(req)),
  );

  app.patch(
    '/admin/settings/receipts',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['receipts'],
        summary: 'Chek sozlamalarini o‘zgartirish (faqat ADMIN)',
        body: receiptSettingsPatchSchema,
        response: { 200: receiptSettingsSchema },
      },
    },
    async (req) => receipts.updateReceiptSettings(db(req), req.body),
  );

  /* B20: buyurtma jarayoni — admin tasdig'i majburiymi (docs/00 §6). */
  app.get(
    '/admin/settings/orders',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'OWNER'),
      schema: {
        tags: ['orders'],
        summary: 'Buyurtma jarayoni sozlamalari',
        response: { 200: orderFlowSettingsSchema },
      },
    },
    async (req) => receipts.getOrderFlowSettings(db(req)),
  );

  app.put(
    '/admin/settings/orders',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['orders'],
        summary: 'Admin tasdig‘ini yoqish/o‘chirish (faqat ADMIN, auditga yoziladi)',
        body: orderFlowSettingsSchema,
        response: { 200: orderFlowSettingsSchema },
      },
    },
    async (req) => receipts.updateOrderFlowSettings(db(req), authOf(req), req.ip, req.body),
  );

  /* B75: bonus — "N blokka M blok", admin agentlarga ruxsat beradi/taqiqlaydi. */
  app.get(
    '/admin/settings/bonus',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'OWNER'),
      schema: {
        tags: ['orders'],
        summary: 'Bonus qoidasi',
        response: { 200: bonusRuleSchema },
      },
    },
    async (req) => receipts.getBonusRule(db(req)),
  );

  app.put(
    '/admin/settings/bonus',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['orders'],
        summary: 'Bonus qoidasini saqlash (faqat ADMIN, auditga yoziladi)',
        body: bonusRuleSchema,
        response: { 200: bonusRuleSchema },
      },
    },
    async (req) => receipts.updateBonusRule(db(req), authOf(req), req.ip, req.body),
  );

  /* B76: chegirma — mahsulot foizi va "N blokdan oshsa X%". */
  app.get(
    '/admin/settings/discount',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'OWNER'),
      schema: {
        tags: ['orders'],
        summary: 'Chegirma qoidasi',
        response: { 200: discountRuleSchema },
      },
    },
    async (req) => receipts.getDiscountRule(db(req)),
  );

  app.put(
    '/admin/settings/discount',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['orders'],
        summary: 'Chegirma qoidasini saqlash (faqat ADMIN, auditga yoziladi)',
        body: discountRuleSchema,
        response: { 200: discountRuleSchema },
      },
    },
    async (req) => receipts.updateDiscountRule(db(req), authOf(req), req.ip, req.body),
  );

  /* B90: ish vaqti — ish kunlari, qabul tugash soati, yetkazish oraliqlari. */
  app.get(
    '/admin/settings/schedule',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'OWNER'),
      schema: {
        tags: ['orders'],
        summary: 'Ish vaqti (ish kunlari, qabul tugash soati, yetkazish oraliqlari)',
        response: { 200: scheduleSettingsSchema },
      },
    },
    async (req) => receipts.getScheduleSettings(db(req)),
  );

  app.put(
    '/admin/settings/schedule',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['orders'],
        summary: 'Ish vaqtini saqlash (faqat ADMIN, auditga yoziladi)',
        body: scheduleSettingsSchema,
        response: { 200: scheduleSettingsSchema },
      },
    },
    async (req) => receipts.updateScheduleSettings(db(req), authOf(req), req.ip, req.body),
  );

  done();
};
