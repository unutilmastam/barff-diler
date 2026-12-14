import {
  orderTrackingSchema,
  receiptCodeSchema,
  trackingLiveSchema,
  trackingReportQuerySchema,
  trackingReportSchema,
  trailQuerySchema,
  trailSchema,
  ulidSchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { requireRole } from '../../plugins/auth';
import * as svc from './service';

/** Jonli kuzatuv (B15, docs/11; docs/04 "Kuzatuv"). Joylashuv manbai — kuryer telefoni. */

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

export const trackingRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  const staff = requireRole('ADMIN', 'MANAGER', 'OWNER');

  app.get(
    '/admin/tracking/live',
    {
      preHandler: staff,
      schema: {
        tags: ['tracking'],
        summary: 'Barcha kuryerlar: oxirgi nuqta, rang, faol buyurtmalar, bugungi ogohlantirishlar',
        response: { 200: trackingLiveSchema },
      },
    },
    async (req, reply) => {
      void reply.header('cache-control', 'no-store');
      return svc.trackingLive(db(req));
    },
  );

  app.get(
    '/admin/tracking/:id/trail',
    {
      preHandler: staff,
      schema: {
        tags: ['tracking'],
        summary: 'Kuryerning kunlik izi (soddalashtirilgan), to‘xtashlar, yetkazishlar',
        params: idParams,
        querystring: trailQuerySchema,
        response: { 200: trailSchema },
      },
    },
    async (req) => svc.courierTrail(db(req), req.params.id, req.query.date),
  );

  app.get(
    '/admin/tracking/report',
    {
      preHandler: staff,
      schema: {
        tags: ['tracking'],
        summary: 'Davr hisoboti (≤ 31 kun): km, harakat/to‘xtash vaqti, yetkazishlar',
        querystring: trackingReportQuerySchema,
        response: { 200: trackingReportSchema },
      },
    },
    async (req) => svc.trackingReport(db(req), req.query),
  );

  app.get(
    '/orders/:id/tracking',
    {
      preHandler: requireRole('AGENT', 'WAREHOUSE', 'ADMIN', 'MANAGER', 'OWNER'),
      schema: {
        tags: ['tracking'],
        summary: 'Buyurtma kuzatuvi: faqat o‘z buyurtmasi (agent) va faqat yo‘lda — aks holda 404',
        params: idParams,
        response: { 200: orderTrackingSchema },
      },
    },
    async (req, reply) => {
      void reply.header('cache-control', 'no-store');
      return svc.orderTracking(db(req), authOf(req), req.params.id);
    },
  );

  app.get(
    '/public/receipts/:code/tracking',
    {
      schema: {
        tags: ['tracking'],
        summary: 'Chek havolasi (`/c/:code`) — shu buyurtma kuryeri, faqat yo‘lda',
        params: z.object({ code: receiptCodeSchema }),
        response: { 200: orderTrackingSchema },
      },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      void reply.header('cache-control', 'no-store');
      void reply.header('x-robots-tag', 'noindex');
      return svc.publicTracking(db(req), req.params.code);
    },
  );

  done();
};
