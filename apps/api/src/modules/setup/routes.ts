import {
  importKindSchema,
  importQuerySchema,
  importReportSchema,
  mockPurgeInputSchema,
  mockPurgeResultSchema,
  mockSummarySchema,
} from '@barff/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod, ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { requireRole } from '../../plugins/auth';
import * as svc from './service';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MAX_BYTES = 10 * 1024 * 1024;

export interface SetupRoutesOptions {
  /** Tozalashdan oldingi zaxira uchun (null — DATABASE_URL yo'q, tozalash o'chiq). */
  databaseUrl: string | null;
  backupDir: string;
}

function database(req: FastifyRequest) {
  const d = req.server.database;
  if (!d) throw AppError.serviceUnavailable('Baza ulanmagan');
  return d;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

const kindParams = z.object({ kind: importKindSchema });

/** Ishga tushirish (B20): Excel import va sinov ma'lumotlarini tozalash — faqat ADMIN. */
export const setupRoutes: FastifyPluginCallbackZod<SetupRoutesOptions> = (app, opts, done) => {
  app.get(
    '/admin/import/:kind/template.xlsx',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['admin'],
        summary: 'Excel namuna fayli (mahsulotlar yoki magazinlar)',
        params: kindParams,
      },
    },
    async (req, reply) =>
      reply
        .header('content-type', XLSX)
        .header(
          'content-disposition',
          `attachment; filename="barff-${req.params.kind}-namuna.xlsx"`,
        )
        .header('cache-control', 'private, no-store')
        .send(svc.importTemplate(req.params.kind)),
  );

  app.register((scope, _o, next) => {
    const up = scope.withTypeProvider<ZodTypeProvider>();
    // Excel fayl — xom ikkilik tana (multipart emas).
    up.addContentTypeParser(
      [XLSX, 'application/octet-stream'],
      { parseAs: 'buffer', bodyLimit: MAX_BYTES },
      (_req, body, cb) => {
        cb(null, body);
      },
    );
    up.post(
      '/admin/import/:kind',
      {
        preHandler: requireRole('ADMIN'),
        bodyLimit: MAX_BYTES,
        schema: {
          tags: ['admin'],
          summary:
            'Excel yuklash: `?dryRun=1` — faqat tekshirish; `0` — yozish (xato bo‘lsa hech narsa yozilmaydi)',
          params: kindParams,
          querystring: importQuerySchema,
          response: { 200: importReportSchema },
        },
        config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      },
      async (req) => {
        const body: unknown = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          throw AppError.badRequest('Excel fayl yuborilmadi');
        }
        return svc.runImport(
          database(req).db,
          authOf(req),
          req.ip,
          req.params.kind,
          body,
          req.query.dryRun,
        );
      },
    );
    next();
  });

  app.get(
    '/admin/mock-data',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['admin'],
        summary: 'Sinov (MOCK) ma’lumotlari soni — tozalashdan oldin',
        response: { 200: mockSummarySchema },
      },
    },
    async (req) => svc.mockSummary(database(req).db, authOf(req).userId),
  );

  app.post(
    '/admin/mock-data/purge',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags: ['admin'],
        summary: 'Sinov ma’lumotlarini tozalash (avval zaxira olinadi). Tasdiq: TOZALASH',
        body: mockPurgeInputSchema,
        response: { 200: mockPurgeResultSchema },
      },
    },
    async (req) => {
      if (!opts.databaseUrl) throw AppError.serviceUnavailable('Baza ulanmagan');
      return svc.purgeMock(database(req), opts.databaseUrl, opts.backupDir, authOf(req), req.ip);
    },
  );

  done();
};
