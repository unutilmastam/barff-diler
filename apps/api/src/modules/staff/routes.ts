import {
  staffDirectorySchema,
  staffAccessCodeRequestSchema,
  staffAccessCodeResponseSchema,
  staffDeviceListSchema,
  staffDeviceQuerySchema,
  staffCreateSchema,
  staffListSchema,
  staffPasswordSchema,
  staffQuerySchema,
  staffUpdateSchema,
  staffUserSchema,
  ulidSchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod, ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { auditLogs } from '../../db/schema';
import { AppError } from '../../lib/errors';
import {
  type AvatarStore,
  imageUrl,
  PHOTO_CONTENT_TYPES,
  SHOP_PHOTO_MAX_BYTES,
} from '../../lib/files';
import { requireRole } from '../../plugins/auth';
import * as devices from '../auth/device';
import * as svc from './service';

/** Xodimlar (docs/04 "Xodimlar"): faqat ADMIN. */

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

const idParams = z.object({ id: ulidSchema });

export interface StaffRoutesOptions {
  avatars: AvatarStore;
}

export const staffRoutes: FastifyPluginCallbackZod<StaffRoutesOptions> = (app, opts, done) => {
  app.get(
    '/staff/directory',
    {
      // B53: barcha xodimlar bir-birining rasmi va ismini ko'radi (VENDOR — yo'q).
      preHandler: requireRole(
        'ADMIN',
        'MANAGER',
        'WAREHOUSE',
        'COURIER',
        'ACCOUNTANT',
        'OWNER',
        'AGENT',
      ),
      schema: {
        tags: ['staff'],
        summary: 'B53: hamkasblar — rasm, ism, rol, telefon (faollar)',
        response: { 200: staffDirectorySchema },
      },
    },
    async (req, reply) => {
      void reply.header('cache-control', 'private, max-age=60');
      return svc.staffDirectory(db(req));
    },
  );

  app.get(
    '/admin/users',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['staff'],
        summary: 'Xodimlar: Agent, Omborchi, Kuryer, Menejer (`?role=&q=`)',
        querystring: staffQuerySchema,
        response: { 200: staffListSchema },
      },
    },
    async (req) => svc.listStaff(db(req), req.query),
  );

  app.post(
    '/admin/users',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['staff'],
        summary: 'Xodim qo‘shish: admin parol beradi; telefon band — 409',
        body: staffCreateSchema,
        response: { 201: staffUserSchema },
      },
    },
    async (req, reply) => {
      const user = await svc.createStaff(db(req), authOf(req), req.ip, req.body);
      return reply.code(201).send(user);
    },
  );

  app.patch(
    '/admin/users/:id',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['staff'],
        summary: 'Ism, telefon, mashina; `isActive: false` — bloklash (sessiyalar yopiladi)',
        params: idParams,
        body: staffUpdateSchema,
        response: { 200: staffUserSchema },
      },
    },
    async (req) => svc.updateStaff(db(req), authOf(req), req.ip, req.params.id, req.body),
  );

  app.post(
    '/admin/users/:id/password',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['staff'],
        summary: 'Yangi parol berish (sessiyalar yopiladi)',
        params: idParams,
        body: staffPasswordSchema,
        response: { 200: staffUserSchema },
      },
    },
    async (req) => svc.setStaffPassword(db(req), authOf(req), req.ip, req.params.id, req.body),
  );

  app.delete(
    '/admin/users/:id',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['staff'],
        summary:
          'Xodimni o‘chirish (ro‘yxatdan yo‘qoladi, kira olmaydi; tarix saqlanadi). Kuryerda faol buyurtma — 409',
        params: idParams,
      },
    },
    async (req, reply) => {
      await svc.deleteStaff(db(req), authOf(req), req.ip, req.params.id);
      return reply.code(204).send(null);
    },
  );

  /* ---------------------------------------------------------------- B25: maxfiy kod, qurilmalar */

  app.post(
    '/admin/users/:id/access-code',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['staff'],
        summary:
          'Maxfiy kirish kodi (5 raqam): `code` berilmasa server yaratadi. Kod faqat shu javobda',
        params: idParams,
        body: staffAccessCodeRequestSchema,
        response: { 200: staffAccessCodeResponseSchema },
      },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      void reply.header('cache-control', 'no-store');
      return svc.setAccessCode(
        db(req),
        app.tokens,
        authOf(req),
        req.ip,
        req.params.id,
        req.body.code,
      );
    },
  );

  app.get(
    '/admin/devices',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['staff'],
        summary: 'Hodim qurilmalari: `filter=blocked` — murojaatlar, `active` — bog‘langanlar',
        querystring: staffDeviceQuerySchema,
        response: { 200: staffDeviceListSchema },
      },
    },
    async (req) => devices.listDevices(db(req), req.query),
  );

  const deviceAction = (path: string, summary: string, action: 'unblock' | 'revoke') =>
    app.post(
      path,
      {
        preHandler: requireRole('ADMIN'),
        schema: {
          tags: ['staff'],
          summary,
          params: idParams,
          response: { 200: z.object({ ok: z.literal(true) }) },
        },
      },
      async (req) => {
        const d = db(req);
        const row =
          action === 'unblock'
            ? await devices.unblockDevice(d, req.params.id)
            : await devices.revokeDevice(d, req.params.id);
        await d.insert(auditLogs).values({
          userId: authOf(req).userId,
          action: `device.${action}`,
          entity: 'device',
          entityId: row.publicId,
          before: { status: row.status },
          after: null,
          ip: req.ip.slice(0, 45),
        });
        return { ok: true as const };
      },
    );
  deviceAction(
    '/admin/devices/:id/unblock',
    'Blokdan ochish — hodim yana kod oynasini ko‘radi',
    'unblock',
  );
  deviceAction(
    '/admin/devices/:id/revoke',
    'Qurilmani bekor qilish (shu qurilmadagi sessiyalar yopiladi)',
    'revoke',
  );

  app.delete(
    '/admin/users/:id/avatar',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['staff'],
        summary: 'Xodim rasmini olib tashlash',
        params: idParams,
        response: { 200: staffUserSchema },
      },
    },
    async (req) => svc.setStaffAvatar(db(req), authOf(req), req.ip, req.params.id, null),
  );

  // <img> sarlavha yubormaydi — nom ULID (taxmin qilib bo'lmaydi), magazin rasmi kabi.
  app.get(
    '/files/avatars/:name',
    {
      schema: {
        tags: ['files'],
        summary: 'Xodim rasmi',
        params: z.object({ name: z.string().max(40) }),
      },
    },
    async (req, reply) => {
      const file = await opts.avatars.read(req.params.name);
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
      '/admin/users/:id/avatar',
      {
        preHandler: requireRole('ADMIN'),
        bodyLimit: SHOP_PHOTO_MAX_BYTES,
        schema: {
          tags: ['staff'],
          summary: 'Xodim rasmi (WebP/JPEG/PNG, ≤ 2 MB; brauzer kvadrat qilib siqadi)',
          params: idParams,
          response: { 200: staffUserSchema },
        },
        config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      },
      async (req) => {
        const body: unknown = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          throw AppError.badRequest('Rasm fayli yuborilmadi');
        }
        const saved = await opts.avatars.save(body);
        if (!saved) throw AppError.badRequest('Faqat rasm (WebP, JPEG, PNG)');
        return svc.setStaffAvatar(db(req), authOf(req), req.ip, req.params.id, imageUrl(saved.key));
      },
    );
    next();
  });

  done();
};
