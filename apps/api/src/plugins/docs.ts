import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { REFRESH_COOKIE } from '@barff/shared';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';
import { APP_VERSION } from '../config';
import * as s from '../db/schema';
import { AppError } from '../lib/errors';
import { bearerToken } from './auth';

/** Bundle (dist/server.js) yonida Swagger UI fayllari — build.mjs nusxalaydi. */
function bundledStaticDir(): string | undefined {
  const dir = join(dirname(fileURLToPath(import.meta.url)), 'docs-static');
  return existsSync(join(dir, 'swagger-ui.css')) ? dir : undefined;
}

/**
 * Hujjatni kim ko'ra oladi: ADMIN — Bearer token yoki (brauzerda) refresh cookie orqali.
 * Cookie yo'li `/api` — Admin ilovasiga kirgan brauzer /api/docs ni ochishi mumkin.
 */
async function isAdminRequest(req: FastifyRequest): Promise<boolean> {
  const database = req.server.database;
  if (!database) return false;
  const bearer = bearerToken(req);
  if (bearer) {
    const claims = await req.server.tokens.verifyAccess(bearer);
    if (claims?.role !== 'ADMIN') return false;
    const [u] = await database.db
      .select({ role: s.users.role, isActive: s.users.isActive })
      .from(s.users)
      .where(eq(s.users.publicId, claims.sub))
      .limit(1);
    return u?.role === 'ADMIN' && u.isActive;
  }
  const raw = req.cookies[REFRESH_COOKIE];
  if (!raw) return false;
  const [row] = await database.db
    .select({ role: s.users.role, isActive: s.users.isActive })
    .from(s.refreshTokens)
    .innerJoin(s.users, eq(s.users.id, s.refreshTokens.userId))
    .where(
      and(
        eq(s.refreshTokens.tokenHash, req.server.tokens.hashRefresh(raw)),
        isNull(s.refreshTokens.revokedAt),
        gt(s.refreshTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return row?.role === 'ADMIN' && row.isActive;
}

/** OpenAPI hujjati: /api/docs (UI) va /api/docs/json. */
export const docsPlugin = fp(
  async (app: FastifyInstance, opts: { adminOnly: boolean }) => {
    await app.register(swagger, {
      openapi: {
        openapi: '3.1.0',
        info: {
          title: 'BARFF Diler API',
          description: 'Dilerlar buyurtma tizimi — REST API (docs/04-API.md)',
          version: APP_VERSION,
        },
        tags: [
          { name: 'system', description: 'Tizim' },
          { name: 'auth', description: 'Kirish va sessiya' },
        ],
        components: {
          securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
        },
        security: [{ bearer: [] }],
      },
      transform: jsonSchemaTransform,
    });
    const baseDir = bundledStaticDir();
    await app.register(swaggerUi, {
      routePrefix: '/api/docs',
      staticCSP: true,
      // Bundle'da swagger-ui o'z logosini __dirname/static dan o'qiydi — shuning uchun yo'lni beramiz.
      ...(baseDir
        ? {
            baseDir,
            logo: {
              type: 'image/svg+xml',
              content: readFileSync(join(baseDir, 'logo.svg')),
            },
          }
        : {}),
      uiConfig: { docExpansion: 'list', deepLinking: true },
      ...(opts.adminOnly
        ? {
            uiHooks: {
              onRequest: (req: FastifyRequest, _reply: unknown, done: (err?: Error) => void) => {
                isAdminRequest(req).then(
                  (ok) => {
                    done(ok ? undefined : AppError.forbidden('Faqat ADMIN uchun'));
                  },
                  (err: unknown) => {
                    done(err instanceof Error ? err : new Error(String(err)));
                  },
                );
              },
            },
          }
        : {}),
    });
  },
  { name: 'docs' },
);
