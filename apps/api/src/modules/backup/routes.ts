import { createReadStream } from 'node:fs';
import type { Readable } from 'node:stream';
import {
  BACKUP_UPLOAD_MAX_BYTES,
  backupCreateResultSchema,
  backupListSchema,
  backupRestoreInputSchema,
  backupRestoreResultSchema,
  backupUploadResultSchema,
} from '@barff/shared';
import { eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod, ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { requireRole } from '../../plugins/auth';
import { verifyPassword } from '../auth/service';
import * as svc from './service';

export interface BackupRoutesOptions {
  /** `null` — DATABASE_URL yo'q: zaxira o'chiq. */
  databaseUrl: string | null;
  dir: string;
  uploadDir?: string;
  keep: number;
}

const nameParams = z.object({ name: z.string().max(64) });
const tags = ['admin'];

function database(req: FastifyRequest) {
  const d = req.server.database;
  if (!d) throw AppError.serviceUnavailable('Baza ulanmagan');
  return d;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

/** B94: zaxira nusxalar — faqat ADMIN. */
export const backupRoutes: FastifyPluginCallbackZod<BackupRoutesOptions> = (app, opts, done) => {
  const cfg = (): svc.BackupConfig => {
    if (!opts.databaseUrl) throw AppError.serviceUnavailable('Baza ulanmagan');
    return {
      databaseUrl: opts.databaseUrl,
      dir: opts.dir,
      keep: opts.keep,
      ...(opts.uploadDir ? { uploadDir: opts.uploadDir } : {}),
    };
  };

  app.get(
    '/admin/backups',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags,
        summary: 'Zaxira nusxalar ro‘yxati (eng yangisi birinchi)',
        response: { 200: backupListSchema },
      },
    },
    () => svc.listItems({ dir: opts.dir, keep: opts.keep }),
  );

  app.post(
    '/admin/backups',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags,
        summary: 'Hozir zaxira olish (baza + rasmlar)',
        response: { 201: backupCreateResultSchema },
      },
      config: { rateLimit: { max: 12, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const r = await svc.createBackup(database(req), cfg(), authOf(req), req.ip);
      return reply.code(201).send(r);
    },
  );

  app.get(
    '/admin/backups/:name',
    {
      preHandler: requireRole('ADMIN'),
      schema: { tags, summary: 'Zaxira faylini yuklab olish', params: nameParams },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const file = svc.backupPath(opts.dir, req.params.name);
      return reply
        .header('content-type', 'application/gzip')
        .header('content-disposition', `attachment; filename="${req.params.name}"`)
        .header('cache-control', 'private, no-store')
        .send(createReadStream(file));
    },
  );

  app.post(
    '/admin/backups/:name/restore',
    {
      preHandler: requireRole('ADMIN'),
      schema: {
        tags,
        summary:
          'Zaxiradan tiklash: avval fayl tekshiriladi va joriy holat saqlanadi. Tasdiq: TIKLASH + parol',
        params: nameParams,
        body: backupRestoreInputSchema,
        response: { 200: backupRestoreResultSchema },
      },
      config: { rateLimit: { max: 12, timeWindow: '1 minute' } },
    },
    async (req) => {
      const db = database(req);
      const auth = authOf(req);
      const [me] = await db.db
        .select({ hash: s.users.passwordHash })
        .from(s.users)
        .where(eq(s.users.id, auth.userId))
        .limit(1);
      if (!(await verifyPassword(req.body.password, me?.hash ?? null))) {
        throw AppError.badRequest('Parol noto‘g‘ri');
      }
      return svc.restoreBackup(db, cfg(), req.params.name, auth, req.ip);
    },
  );

  app.register((scope, _o, next) => {
    const up = scope.withTypeProvider<ZodTypeProvider>();
    // Zaxira fayli — xom oqim (xotiraga to'liq yuklanmaydi), hajmi xizmatda cheklanadi.
    up.addContentTypeParser(
      ['application/gzip', 'application/x-gzip', 'application/octet-stream'],
      (_req, payload, cb) => {
        cb(null, payload);
      },
    );
    up.post(
      '/admin/backups/upload',
      {
        preHandler: requireRole('ADMIN'),
        bodyLimit: BACKUP_UPLOAD_MAX_BYTES,
        schema: {
          tags,
          summary: 'Kompyuterdagi zaxira faylini serverga qaytarish (tekshiriladi, tiklanmaydi)',
          response: { 201: backupUploadResultSchema },
        },
        config: { rateLimit: { max: 12, timeWindow: '1 minute' } },
      },
      async (req, reply) => {
        const body = req.body as Readable | undefined;
        if (!body || typeof body.pipe !== 'function') {
          throw AppError.badRequest('Zaxira fayli yuborilmadi');
        }
        const r = await svc.saveUpload(database(req), cfg(), body, authOf(req), req.ip);
        return reply.code(201).send(r);
      },
    );
    next();
  });

  done();
};
