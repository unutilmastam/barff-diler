import {
  courierCashQuerySchema,
  courierCashSchema,
  courierFileSchema,
  courierHistoryQuerySchema,
  courierHistorySchema,
  courierStatusBodySchema,
  courierTaskDetailSchema,
  courierTasksSchema,
  PACKED_PHOTO_MAX_BYTES,
  handoverInputSchema,
  phoneLocationSchema,
  tripHandoverResultSchema,
  ulidSchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod, ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { handoverTrip } from '../finance/cash';
import { AppError } from '../../lib/errors';
import {
  imageUrl,
  PHOTO_CONTENT_TYPES,
  type ProofPhotoStore,
  type SignatureStore,
  type WebpPhotoStore,
} from '../../lib/files';
import { requireRole } from '../../plugins/auth';
import * as tracking from '../tracking/service';
import * as svc from './service';

/** Kuryer ilovasi (B14; docs/04 "Kuryer"). Holat o'zgarishi — `POST /orders/:id/transition`. */

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

export interface CourierRoutesOptions {
  proofPhotos: ProofPhotoStore;
  signatures: SignatureStore;
}

const idParams = z.object({ id: ulidSchema });
const nameParams = z.object({ name: z.string().max(40) });

export const courierRoutes: FastifyPluginCallbackZod<CourierRoutesOptions> = (app, opts, done) => {
  const courier = requireRole('COURIER');

  app.get(
    '/courier/orders',
    {
      preHandler: courier,
      schema: {
        tags: ['courier'],
        summary:
          'Kuryer topshiriqlari: ASSIGNED/ACCEPTED/ON_THE_WAY, holat, sozlama, qo‘ldagi naqd',
        response: { 200: courierTasksSchema },
      },
    },
    async (req) => svc.courierTasks(db(req), authOf(req)),
  );

  app.get(
    '/courier/orders/:id',
    {
      preHandler: courier,
      schema: {
        tags: ['courier'],
        summary: 'Topshiriq tafsiloti (faqat o‘ziga biriktirilgan)',
        params: idParams,
        response: { 200: courierTaskDetailSchema },
      },
    },
    async (req) => svc.courierTask(db(req), authOf(req), req.params.id),
  );

  app.get(
    '/courier/cash',
    {
      preHandler: courier,
      schema: {
        tags: ['courier'],
        summary: 'Kassa: kun bo‘yicha olingan naqd, adminga topshirilmagan qismi',
        querystring: courierCashQuerySchema,
        response: { 200: courierCashSchema },
      },
    },
    async (req) => svc.courierCash(db(req), authOf(req), req.query.date),
  );

  app.get(
    '/courier/history',
    {
      preHandler: courier,
      schema: {
        tags: ['courier'],
        summary: 'Yakunlangan yetkazishlar (DELIVERED/FAILED), sahifalab',
        querystring: courierHistoryQuerySchema,
        response: { 200: courierHistorySchema },
      },
    },
    async (req) => svc.courierHistory(db(req), authOf(req), req.query.page),
  );

  app.patch(
    '/courier/status',
    {
      preHandler: courier,
      schema: {
        tags: ['courier'],
        summary:
          '«Ishdaman» (FREE, birinchi marta `consent: true`) / «Dam» (OFF). Faol buyurtma bo‘lsa OFF — 409',
        body: courierStatusBodySchema,
        response: { 200: z.object({ status: z.enum(['FREE', 'BUSY', 'OFF']) }) },
      },
    },
    async (req) => svc.setCourierStatus(db(req), authOf(req), req.body),
  );

  app.post(
    '/courier/location',
    {
      preHandler: courier,
      schema: {
        tags: ['courier'],
        summary:
          'Telefon joylashuvi (B15): «Ishdaman» da ~10 s. «Dam» — 409; hududdan tashqari/sakrash — tashlanadi',
        body: phoneLocationSchema,
        response: {
          200: z.object({
            saved: z.boolean(),
            reason: z.enum(['TOO_SOON', 'OUT_OF_AREA', 'JUMP', 'OLD']).optional(),
          }),
        },
      },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req) => tracking.ingestPhone(db(req), authOf(req), req.body),
  );

  app.post(
    '/admin/trips/:id/handover',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'ACCOUNTANT'),
      schema: {
        tags: ['dispatch'],
        summary:
          'Reys naqdini kuryerdan qabul qilish → kassaga (B17). Sanalgan ≠ kutilgan bo‘lsa izoh shart',
        params: idParams,
        body: handoverInputSchema.nullish(),
        response: { 200: tripHandoverResultSchema },
      },
    },
    async (req) => handoverTrip(db(req), authOf(req), req.params.id, req.body ?? {}),
  );

  const serve = (path: string, store: WebpPhotoStore, summary: string) => {
    app.get(
      path,
      {
        // B39: agent ham o'z buyurtmasi tafsilotida ko'radi (nom — taxmin qilib bo'lmaydigan ULID).
        // B51: omborchi — "Yuborilganlar" da.
        preHandler: requireRole(
          'COURIER',
          'ADMIN',
          'MANAGER',
          'OWNER',
          'ACCOUNTANT',
          'AGENT',
          'WAREHOUSE',
        ),
        schema: { tags: ['courier'], summary, params: nameParams },
      },
      async (req, reply) => {
        const file = await store.read(req.params.name);
        if (!file) throw AppError.notFound('Fayl topilmadi');
        return reply
          .header('content-type', file.contentType)
          .header('cache-control', 'private, max-age=31536000, immutable')
          .header('x-content-type-options', 'nosniff')
          .send(file.data);
      },
    );
  };
  serve('/files/proofs/:name', opts.proofPhotos, 'Yetkazish dalili rasmi');
  serve('/files/signatures/:name', opts.signatures, 'Qabul qiluvchi imzosi');

  app.register((scope, _o, next) => {
    const up = scope.withTypeProvider<ZodTypeProvider>();
    up.addContentTypeParser(
      [...PHOTO_CONTENT_TYPES],
      { parseAs: 'buffer', bodyLimit: PACKED_PHOTO_MAX_BYTES },
      (_req, body, cb) => {
        cb(null, body);
      },
    );
    const upload = (path: string, store: WebpPhotoStore, summary: string) => {
      up.post(
        path,
        {
          preHandler: courier,
          bodyLimit: PACKED_PHOTO_MAX_BYTES,
          schema: { tags: ['courier'], summary, response: { 201: courierFileSchema } },
          config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
        },
        async (req, reply) => {
          const body: unknown = req.body;
          if (!Buffer.isBuffer(body) || body.length === 0) {
            throw AppError.badRequest('Fayl yuborilmadi');
          }
          const saved = await store.save(body);
          if (!saved) throw AppError.badRequest('Faqat rasm (WebP, JPEG, PNG)');
          return reply.status(201).send({ key: saved.key, url: imageUrl(saved.key) });
        },
      );
    };
    upload(
      '/courier/proof-photos',
      opts.proofPhotos,
      'Yuk rasmi (≤ 2 MB). Kalit → transition DELIVERED `proofPhotoKey`',
    );
    upload(
      '/courier/signatures',
      opts.signatures,
      'Imzo (PNG). Kalit → transition DELIVERED `signatureKey`',
    );
    next();
  });

  done();
};
