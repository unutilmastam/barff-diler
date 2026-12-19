import {
  geoReverseQuerySchema,
  geoReverseResponseSchema,
  geoSuggestQuerySchema,
  geoSuggestResponseSchema,
  geoUsageSchema,
  latLngParamSchema,
  shopCreateSchema,
  shopImageResponseSchema,
  shopListQuerySchema,
  shopListSchema,
  shopPatchResponseSchema,
  shopPatchSchema,
  shopSchema,
  shopSyncQuerySchema,
  shopSyncSchema,
  ulidSchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod, ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { inUzbekistan } from '../../lib/geo';
import {
  imageUrl,
  PHOTO_CONTENT_TYPES,
  SHOP_PHOTO_MAX_BYTES,
  type ShopPhotoStore,
} from '../../lib/files';
import { requireRole } from '../../plugins/auth';
import type { GeoService } from '../geo/service';
import * as svc from './service';

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

/** Magazinlarni ko'radiganlar. Ombor, kuryer va VENDOR — yo'q (kuryer manzilni buyurtmadan oladi). */
const SHOP_VIEW = ['AGENT', 'ADMIN', 'MANAGER', 'ACCOUNTANT', 'OWNER'] as const;
/** Yaratish/tahrirlash: diler (agent) va boshqaruv. */
const SHOP_EDIT = ['AGENT', 'ADMIN', 'MANAGER'] as const;

const idParams = z.object({ id: ulidSchema });

export interface ShopRoutesOptions {
  geo: GeoService | null;
  photos: ShopPhotoStore;
}

/** docs/13 §11: /shops, /geo/*. */
/** B95: SMY Control "faqat O'zbekiston" yoqqan bo'lsa — magazin nuqtasi O'zbekiston hududida. */
async function assertShopLocation(req: FastifyRequest, lat?: number, lng?: number) {
  if (lat === undefined || lng === undefined) return;
  const region = req.server.region;
  if (!region || !(await region.settings()).mapUzOnly) return;
  if (!inUzbekistan(lat, lng)) {
    throw AppError.badRequest('Magazin manzili O‘zbekiston Respublikasi hududida bo‘lishi kerak', {
      field: 'location',
    });
  }
}

export const shopRoutes: FastifyPluginCallbackZod<ShopRoutesOptions> = (app, opts, done) => {
  const geo = () => {
    if (!opts.geo) throw AppError.serviceUnavailable();
    return opts.geo;
  };

  /* -------------------------------------------------------------- geo */

  app.get(
    '/geo/reverse',
    {
      preHandler: requireRole(...SHOP_EDIT),
      schema: {
        tags: ['geo'],
        summary:
          'Teskari geokodlash (Yandex proksi, o‘zbekcha manzil, 90 kunlik kesh). `available:false` — qo‘lda rejim',
        querystring: geoReverseQuerySchema,
        response: { 200: geoReverseResponseSchema },
      },
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    },
    async (req) => geo().reverse(req.query.lat, req.query.lng),
  );

  app.get(
    '/geo/suggest',
    {
      preHandler: requireRole(...SHOP_EDIT),
      schema: {
        tags: ['geo'],
        summary: 'Manzil qidiruvi (kamida 3 belgi)',
        querystring: geoSuggestQuerySchema,
        response: { 200: geoSuggestResponseSchema },
      },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req) => geo().suggest(req.query.q, req.query.lat, req.query.lng),
  );

  app.get(
    '/admin/geo/usage',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'OWNER'),
      schema: {
        tags: ['geo'],
        summary: 'Bugungi geokoder sarfi (bepul kalit limiti)',
        response: { 200: geoUsageSchema },
      },
    },
    async () => geo().usage(),
  );

  /* -------------------------------------------------------------- magazinlar */

  app.get(
    '/shops',
    {
      preHandler: requireRole(...SHOP_VIEW),
      schema: {
        tags: ['shops'],
        summary: 'Magazinlar: `?q=&near=lat,lng&mine=1&debt=1&stale=1&sort=near|name|lastOrder`',
        querystring: shopListQuerySchema,
        response: { 200: shopListSchema },
      },
    },
    async (req) => svc.listShops(db(req), authOf(req), req.query),
  );

  app.get(
    '/shops/sync',
    {
      preHandler: requireRole(...SHOP_VIEW),
      schema: {
        tags: ['shops'],
        summary: 'Offline kesh uchun: `since` dan keyin o‘zgarganlar va olib tashlanganlar',
        querystring: shopSyncQuerySchema,
        response: { 200: shopSyncSchema },
      },
    },
    async (req) =>
      svc.syncShops(db(req), authOf(req), req.query.since ? new Date(req.query.since) : undefined),
  );

  app.get(
    '/shops/:id',
    {
      preHandler: requireRole(...SHOP_VIEW),
      schema: {
        tags: ['shops'],
        summary: 'Magazin',
        params: idParams,
        querystring: z.object({ near: latLngParamSchema.optional() }),
        response: { 200: shopSchema },
      },
    },
    async (req) => svc.getShop(db(req), authOf(req), req.params.id, req.query.near),
  );

  app.post(
    '/shops',
    {
      preHandler: requireRole(...SHOP_EDIT),
      schema: {
        tags: ['shops'],
        summary:
          'Yangi magazin. 409 SHOP_DUPLICATE_SUSPECT + `details.candidates` — `force: true` bilan o‘tadi; `clientId` — offline takror yuborish',
        body: shopCreateSchema,
        response: { 200: shopSchema, 201: shopSchema },
      },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      await assertShopLocation(req, req.body.lat, req.body.lng);
      const r = await svc.createShop(db(req), authOf(req), req.body, (k) => opts.photos.exists(k));
      return reply.status(r.created ? 201 : 200).send(r.shop);
    },
  );

  app.patch(
    '/shops/:id',
    {
      preHandler: requireRole(...SHOP_EDIT),
      schema: {
        tags: ['shops'],
        summary:
          'Tahrir: o‘zi qo‘shgan (yoki admin) — darhol; boshqa dilerniki — admin tasdig‘iga so‘rov',
        params: idParams,
        body: shopPatchSchema,
        response: { 200: shopPatchResponseSchema },
      },
    },
    async (req) => {
      await assertShopLocation(req, req.body.lat, req.body.lng);
      return svc.patchShop(db(req), authOf(req), req.params.id, req.body, (k) =>
        opts.photos.exists(k),
      );
    },
  );

  /* -------------------------------------------------------------- rasm */

  // <img> Authorization sarlavhasini yubormaydi — nom ULID (taxmin qilib bo'lmaydi), mahsulot rasmi kabi.
  app.get(
    '/files/shops/:name',
    {
      schema: {
        tags: ['files'],
        summary: 'Magazin rasmi',
        params: z.object({ name: z.string().max(40) }),
      },
    },
    async (req, reply) => {
      const file = await opts.photos.read(req.params.name);
      if (!file) throw AppError.notFound('Rasm topilmadi');
      return reply
        .header('content-type', file.contentType)
        .header('cache-control', 'public, max-age=31536000, immutable')
        .header('x-content-type-options', 'nosniff')
        .send(file.data);
    },
  );

  app.register((scope, _o, next) => {
    const up = scope.withTypeProvider<ZodTypeProvider>();
    up.addContentTypeParser(
      [...PHOTO_CONTENT_TYPES],
      { parseAs: 'buffer', bodyLimit: SHOP_PHOTO_MAX_BYTES },
      (_req, body, cb) => {
        cb(null, body);
      },
    );
    up.post(
      '/shop-photos',
      {
        preHandler: requireRole(...SHOP_EDIT),
        bodyLimit: SHOP_PHOTO_MAX_BYTES,
        schema: {
          tags: ['shops'],
          summary: 'Magazin rasmi (WebP/JPEG/PNG, ≤ 2 MB; brauzer siqadi)',
          response: { 201: shopImageResponseSchema },
        },
        config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      },
      async (req, reply) => {
        const body: unknown = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          throw AppError.badRequest('Rasm fayli yuborilmadi');
        }
        const saved = await opts.photos.save(body);
        if (!saved) throw AppError.badRequest('Faqat rasm (WebP, JPEG, PNG)');
        return reply.status(201).send({ key: saved.key, url: imageUrl(saved.key) });
      },
    );
    next();
  });

  done();
};
