import {
  staffCreateSchema,
  staffListSchema,
  staffPasswordSchema,
  staffQuerySchema,
  staffUpdateSchema,
  staffUserSchema,
  ulidSchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { requireRole } from '../../plugins/auth';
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

export const staffRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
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

  done();
};
