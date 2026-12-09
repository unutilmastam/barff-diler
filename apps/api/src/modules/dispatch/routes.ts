import {
  dispatchAssignInputSchema,
  dispatchAssignResultSchema,
  dispatchBoardSchema,
  dispatchQuerySchema,
  orderAssignInputSchema,
  ulidSchema,
  warehouseCourierListSchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { requireRole } from '../../plugins/auth';
import { warehouseCouriers } from '../warehouse/service';
import * as svc from './service';

/** Admin dispetcher (B13; docs/04 "Dispetcher"). */

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

/** Kuryerga beruvchilar (docs/00: ombor ham beradi). */
const ASSIGNERS = ['ADMIN', 'MANAGER', 'WAREHOUSE'] as const;

export const dispatchRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.get(
    '/admin/dispatch',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'OWNER'),
      schema: {
        tags: ['dispatch'],
        summary:
          'Dispetcher: tayyor/qaytgan buyurtmalar (xarita nuqtalari), kuryerlar (yuklama), faol reyslar',
        querystring: dispatchQuerySchema,
        response: { 200: dispatchBoardSchema },
      },
    },
    async (req) => svc.dispatchBoard(db(req), req.query),
  );

  app.get(
    '/admin/couriers',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'OWNER'),
      schema: {
        tags: ['dispatch'],
        summary: 'Kuryerlar: holat, hozirgi yuklama, bugun yetkazilgan',
        response: { 200: warehouseCourierListSchema },
      },
    },
    async (req) => ({ items: await warehouseCouriers(db(req)) }),
  );

  app.post(
    '/admin/dispatch/assign',
    {
      preHandler: requireRole(...ASSIGNERS),
      schema: {
        tags: ['dispatch'],
        summary:
          'Bir nechta buyurtmani bitta kuryerga (reys). Har biri alohida o‘tadi: `assigned` + `failed`',
        body: dispatchAssignInputSchema,
        response: { 200: dispatchAssignResultSchema },
      },
    },
    async (req) => svc.assignOrders(db(req), authOf(req), req.body),
  );

  app.post(
    '/orders/:id/assign',
    {
      preHandler: requireRole(...ASSIGNERS),
      schema: {
        tags: ['dispatch'],
        summary:
          'Bitta buyurtmani kuryerga berish yoki kuryerni almashtirish (READY/FAILED/ASSIGNED → ASSIGNED)',
        params: z.object({ id: ulidSchema }),
        body: orderAssignInputSchema,
        response: { 200: dispatchAssignResultSchema },
      },
    },
    async (req) => {
      const auth = authOf(req);
      await svc.assignOne(db(req), auth, req.params.id, req.body.courierId, req.body.version);
      return {
        tripId: await svc.tripOf(db(req), req.params.id),
        assigned: [req.params.id],
        failed: [],
      };
    },
  );

  done();
};
