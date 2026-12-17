import { analyticsQuerySchema, analyticsSchema } from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { AppError } from '../../lib/errors';
import { requireRole } from '../../plugins/auth';
import { analytics } from './service';

/** B80: Analitika — agent (o'z savdosi) va rahbariyat (butun savdo). */

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

export const analyticsRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  app.get(
    '/analytics',
    {
      preHandler: requireRole('ADMIN', 'MANAGER', 'ACCOUNTANT', 'OWNER', 'AGENT'),
      schema: {
        tags: ['analytics'],
        summary: 'Analitika: `?period=day|week|month|quarter` (agent — faqat o‘z savdosi)',
        querystring: analyticsQuerySchema,
        response: { 200: analyticsSchema },
      },
    },
    async (req) => {
      if (!req.auth) throw AppError.unauthorized();
      return analytics(db(req), req.auth, req.query.period);
    },
  );
  done();
};
