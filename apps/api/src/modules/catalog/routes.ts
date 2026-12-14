import {
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_TYPES,
  adminProductListSchema,
  adminProductSchema,
  catalogListSchema,
  catalogProductSchema,
  catalogQuerySchema,
  categoryCreateSchema,
  categorySchema,
  priceListCreateSchema,
  priceListItemsResponseSchema,
  priceListItemsUpdateSchema,
  priceListPatchSchema,
  priceListSchema,
  productImageQuerySchema,
  productImageResponseSchema,
  productInputSchema,
  productPatchSchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod, ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { imageUrl, type ProductImageStore } from '../../lib/files';
import { clientIp } from '../../lib/runtime';
import { requireRole } from '../../plugins/auth';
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

const productIdParams = z.object({ id: z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/) });
const priceListIdParams = z.object({ id: z.coerce.number().int().positive() });
const okSchema = z.object({ ok: z.literal(true) });

/** Katalogni ko'radiganlar: VENDOR (SMY) zavod ma'lumotlarini ko'rmaydi (docs/09). */
const CATALOG = [
  'AGENT',
  'ADMIN',
  'MANAGER',
  'ACCOUNTANT',
  'OWNER',
  'WAREHOUSE',
  'COURIER',
] as const;
/** Boshqaruv (yozish): ADMIN, MANAGER. Ko'rish: + OWNER (direktor, docs/02 §5). */
const EDIT = ['ADMIN', 'MANAGER'] as const;
const VIEW = ['ADMIN', 'MANAGER', 'OWNER'] as const;

export interface CatalogRoutesOptions {
  images: ProductImageStore;
}

/** docs/04 "Katalog" + mahsulot rasmlari. */
export const catalogRoutes: FastifyPluginCallbackZod<CatalogRoutesOptions> = (app, opts, done) => {
  /* -------------------------------------------------------------- katalog (hamma) */

  app.get(
    '/categories',
    {
      preHandler: requireRole(...CATALOG),
      schema: {
        tags: ['catalog'],
        summary: 'Kategoriyalar',
        response: { 200: z.array(categorySchema) },
      },
    },
    async (req) => svc.listCategories(db(req)),
  );

  app.get(
    '/products',
    {
      preHandler: requireRole(...CATALOG),
      schema: {
        tags: ['catalog'],
        summary:
          'Katalog: narx — `?shopId=` bo‘lsa magazin narx turi, aks holda standart; qoldiq — faqat IN_STOCK/LOW/OUT',
        querystring: catalogQuerySchema,
        response: { 200: catalogListSchema },
      },
    },
    async (req) => {
      const auth = authOf(req);
      const d = db(req);
      const pricing = await svc.shopPricing(d, auth, req.query.shopId);
      const items = await svc.listCatalog(d, {
        priceListId: pricing.priceListId,
        onlyPriced: auth.role === 'AGENT',
        q: req.query.q,
        category: req.query.category,
      });
      return { items, total: items.length, page: 1, minOrderAmount: pricing.minOrderAmount };
    },
  );

  app.get(
    '/products/:id',
    {
      preHandler: requireRole(...CATALOG),
      schema: {
        tags: ['catalog'],
        summary: 'Mahsulot',
        params: productIdParams,
        querystring: catalogQuerySchema.pick({ shopId: true }),
        response: { 200: catalogProductSchema },
      },
    },
    async (req) => {
      const auth = authOf(req);
      const d = db(req);
      const [item] = await svc.listCatalog(d, {
        priceListId: (await svc.shopPricing(d, auth, req.query.shopId)).priceListId,
        onlyPriced: auth.role === 'AGENT',
        productId: req.params.id,
      });
      if (!item) throw AppError.notFound('Mahsulot topilmadi');
      return item;
    },
  );

  /* -------------------------------------------------------------- rasmlar */

  // Mahsulot rasmi — <img> sarlavhasiz so'raydi, shuning uchun ochiq (maxfiy emas).
  app.get(
    '/files/products/:name',
    {
      schema: {
        tags: ['files'],
        summary: 'Mahsulot rasmi',
        params: z.object({ name: z.string().max(80) }),
      },
    },
    async (req, reply) => {
      const file = await opts.images.read(req.params.name);
      if (!file) throw AppError.notFound('Rasm topilmadi');
      return reply
        .header('content-type', file.contentType)
        .header(
          'cache-control',
          file.immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=86400',
        )
        .header('x-content-type-options', 'nosniff')
        .send(file.data);
    },
  );

  /* -------------------------------------------------------------- admin: mahsulotlar */

  app.register((scope, _o, next) => {
    const admin = scope.withTypeProvider<ZodTypeProvider>();
    // Rasm: xom ikkilik tana (multipart emas) — brauzer siqib, to'g'ridan-to'g'ri yuboradi.
    admin.addContentTypeParser(
      [...PRODUCT_IMAGE_TYPES],
      { parseAs: 'buffer', bodyLimit: PRODUCT_IMAGE_MAX_BYTES },
      (_req, body, cb) => {
        cb(null, body);
      },
    );

    admin.post(
      '/admin/product-images',
      {
        preHandler: requireRole(...EDIT),
        bodyLimit: PRODUCT_IMAGE_MAX_BYTES,
        schema: {
          tags: ['admin'],
          summary:
            'Mahsulot rasmini yuklash (image/webp|png|jpeg, ≤ 3 MB). `?for=<kalit>&width=200|400|800` — shu rasmning WebP varianti',
          querystring: productImageQuerySchema,
          response: { 201: productImageResponseSchema },
        },
        config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      },
      async (req, reply) => {
        const body: unknown = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          throw AppError.badRequest('Rasm fayli yuborilmadi');
        }
        const { for: forKey, width } = req.query;
        if (forKey !== undefined || width !== undefined) {
          if (forKey === undefined || width === undefined) {
            throw AppError.badRequest('Variant uchun `for` va `width` birga kerak');
          }
          const variant = await opts.images.saveVariant(forKey, width, body);
          if (!variant) throw AppError.badRequest('Variant faqat yuklangan rasm uchun va WebP');
          return reply.status(201).send({ key: variant.key, url: imageUrl(variant.key) });
        }
        const saved = await opts.images.save(body);
        if (!saved) throw AppError.badRequest('Faqat JPEG, PNG yoki WebP rasm');
        return reply.status(201).send({ key: saved.key, url: imageUrl(saved.key) });
      },
    );

    admin.get(
      '/admin/products',
      {
        preHandler: requireRole(...VIEW),
        schema: {
          tags: ['admin'],
          summary: 'Mahsulotlar (qoldiq, standart narx)',
          querystring: z.object({
            q: z.string().trim().max(60).optional(),
            category: z.string().max(60).optional(),
            status: z.enum(['active', 'inactive', 'all']).default('all'),
          }),
          response: { 200: adminProductListSchema },
        },
      },
      async (req) => {
        const items = await svc.listAdminProducts(db(req), req.query);
        return { items, total: items.length, page: 1 };
      },
    );

    admin.get(
      '/admin/products/:id',
      {
        preHandler: requireRole(...VIEW),
        schema: {
          tags: ['admin'],
          summary: 'Mahsulot (admin)',
          params: productIdParams,
          response: { 200: adminProductSchema },
        },
      },
      async (req) => svc.getAdminProduct(db(req), req.params.id),
    );

    admin.post(
      '/admin/categories',
      {
        preHandler: requireRole(...EDIT),
        schema: {
          tags: ['admin'],
          summary: 'Kategoriya yaratish (B35: mahsulot formasidan, faqat nomi)',
          body: categoryCreateSchema,
          response: { 201: categorySchema },
        },
      },
      async (req, reply) => reply.status(201).send(await svc.createCategory(db(req), req.body)),
    );

    admin.post(
      '/admin/products',
      {
        preHandler: requireRole(...EDIT),
        schema: {
          tags: ['admin'],
          summary: 'Mahsulot yaratish',
          body: productInputSchema,
          response: { 201: adminProductSchema },
        },
      },
      async (req, reply) => {
        const created = await svc.createProduct(db(req), authOf(req), clientIp(req), req.body);
        return reply.status(201).send(created);
      },
    );

    admin.patch(
      '/admin/products/:id',
      {
        preHandler: requireRole(...EDIT),
        schema: {
          tags: ['admin'],
          summary: 'Mahsulotni tahrirlash',
          params: productIdParams,
          body: productPatchSchema,
          response: { 200: adminProductSchema },
        },
      },
      async (req) =>
        svc.updateProduct(db(req), authOf(req), clientIp(req), req.params.id, req.body),
    );

    admin.delete(
      '/admin/products/:id',
      {
        preHandler: requireRole(...EDIT),
        schema: {
          tags: ['admin'],
          summary: 'Mahsulotni o‘chirish (yumshoq)',
          params: productIdParams,
          response: { 200: okSchema },
        },
      },
      async (req) => {
        await svc.deleteProduct(db(req), authOf(req), clientIp(req), req.params.id);
        return { ok: true as const };
      },
    );

    /* ------------------------------------------------------------ admin: narx turlari */

    admin.get(
      '/admin/price-lists',
      {
        preHandler: requireRole(...VIEW),
        schema: {
          tags: ['admin'],
          summary: 'Narx turlari',
          response: { 200: z.array(priceListSchema) },
        },
      },
      async (req) => svc.listPriceLists(db(req)),
    );

    admin.post(
      '/admin/price-lists',
      {
        preHandler: requireRole(...EDIT),
        schema: {
          tags: ['admin'],
          summary: 'Narx turi yaratish (ixtiyoriy: boshqasidan nusxa ± %)',
          body: priceListCreateSchema,
          response: { 201: priceListSchema },
        },
      },
      async (req, reply) => {
        const created = await svc.createPriceList(db(req), authOf(req), clientIp(req), req.body);
        return reply.status(201).send(created);
      },
    );

    admin.patch(
      '/admin/price-lists/:id',
      {
        preHandler: requireRole(...EDIT),
        schema: {
          tags: ['admin'],
          summary: 'Narx turi: nom yoki standart',
          params: priceListIdParams,
          body: priceListPatchSchema,
          response: { 200: priceListSchema },
        },
      },
      async (req) =>
        svc.updatePriceList(db(req), authOf(req), clientIp(req), req.params.id, req.body),
    );

    admin.get(
      '/admin/price-lists/:id/items',
      {
        preHandler: requireRole(...VIEW),
        schema: {
          tags: ['admin'],
          summary: 'Narx turi — barcha mahsulotlar narxi (jadval)',
          params: priceListIdParams,
          response: { 200: priceListItemsResponseSchema },
        },
      },
      async (req) => svc.getPriceListItems(db(req), req.params.id),
    );

    admin.put(
      '/admin/price-lists/:id/items',
      {
        preHandler: requireRole(...EDIT),
        schema: {
          tags: ['admin'],
          summary: 'Narxlarni ommaviy saqlash (null — narxni olib tashlash)',
          params: priceListIdParams,
          body: priceListItemsUpdateSchema,
          response: { 200: priceListItemsResponseSchema },
        },
      },
      async (req) =>
        svc.updatePriceListItems(
          db(req),
          authOf(req),
          clientIp(req),
          req.params.id,
          req.body.items,
        ),
    );

    next();
  });

  done();
};
