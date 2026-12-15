import {
  DEBT_EDIT_ROLES,
  DEBT_VIEW_ROLES,
  debtDetailSchema,
  debtExtendInputSchema,
  debtListQuerySchema,
  debtListSchema,
  debtPayInputSchema,
  ulidSchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { requireRole } from '../../plugins/auth';
import * as svc from './service';

/** B57: "Qarzlar" (docs/04 "Qarzlar") — Admin, Ombor, Agent. */

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

const shopParams = z.object({ shopId: ulidSchema });
const tags = ['debts'];

export const debtRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  const VIEW = requireRole(...DEBT_VIEW_ROLES);
  const EDIT = requireRole(...DEBT_EDIT_ROLES);

  app.get(
    '/debts',
    {
      preHandler: VIEW,
      schema: {
        tags,
        summary: 'B57: qarzdorlar — magazin, qarz, eng yaqin muddat',
        querystring: debtListQuerySchema,
        response: { 200: debtListSchema },
      },
    },
    async (req, reply) => {
      void reply.header('cache-control', 'no-store');
      return svc.listDebts(db(req), authOf(req), req.query);
    },
  );

  app.get(
    '/debts/:shopId',
    {
      preHandler: VIEW,
      schema: {
        tags,
        summary: 'B57: magazin qarzi — ochiq qarzlar, tarix (kim, qachon)',
        params: shopParams,
        response: { 200: debtDetailSchema },
      },
    },
    async (req, reply) => {
      void reply.header('cache-control', 'no-store');
      return svc.debtDetail(db(req), authOf(req), req.params.shopId);
    },
  );

  app.post(
    '/debts/:shopId/pay',
    {
      preHandler: EDIT,
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: {
        tags,
        summary: 'B57: qarzga pul — olingani yopiladi, qolgani qarz',
        params: shopParams,
        body: debtPayInputSchema,
        response: { 200: debtDetailSchema },
      },
    },
    async (req) => svc.payDebt(db(req), authOf(req), req.params.shopId, req.body),
  );

  app.post(
    '/debts/:shopId/extend',
    {
      preHandler: EDIT,
      schema: {
        tags,
        summary: 'B57: qarz muddatini uzaytirish',
        params: shopParams,
        body: debtExtendInputSchema,
        response: { 200: debtDetailSchema },
      },
    },
    async (req) => svc.extendDebt(db(req), authOf(req), req.params.shopId, req.body),
  );

  done();
};
