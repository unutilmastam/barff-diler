/**
 * B118: Konkurs (BARFF Grand Giveaway) — admin ilovasida faqat ko'rish.
 * Ma'lumot konkurs serveridan SMY Control orqali (imzolangan) keladi; SMY'da "Admin ilovasiga
 * chiqarish" yoqilmagan bo'lsa — 403. Rol: ADMIN, OWNER, MANAGER. Obuna middleware'i — app.ts global.
 */
import {
  KONKURS_VIEW_ROLES,
  konkursDrawsSchema,
  konkursListQuerySchema,
  konkursListSchema,
  konkursStatusSchema,
} from '@barff/shared';
import { eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { requireRole } from '../../plugins/auth';
import { setupControls } from '../setup/controls';

/** Bo'lim bu loyihada yoqilmagan — "yo'q" (404), rol taqiqidan (403) ajralib tursin. */
const OFF = () =>
  new AppError(404, 'NOT_FOUND', 'Konkurs bo‘limi yoqilmagan', { reason: 'KONKURS_OFF' });
new AppError(403, 'FORBIDDEN', 'Konkurs bo‘limi yoqilmagan', { reason: 'KONKURS_OFF' });

/** SMY orqali konkurs serveriga so'rov; JSON javob bo'lsa — sxema bilan tekshiriladi. */
async function pass(req: FastifyRequest, path: string): Promise<Response> {
  const database = req.server.database;
  const smy = req.server.smy;
  if (!database) throw AppError.serviceUnavailable();
  if (!(await setupControls(database.db)).konkurs) throw OFF();
  if (!smy) throw AppError.serviceUnavailable('SMY Control ulanmagan');
  let actor = 'Admin';
  if (req.auth) {
    const [u] = await database.db
      .select({ name: s.users.fullName })
      .from(s.users)
      .where(eq(s.users.id, req.auth.userId))
      .limit(1);
    actor = u?.name ?? actor;
  }
  let res: Response;
  try {
    res = await smy.konkurs(path, actor);
  } catch {
    throw AppError.serviceUnavailable('Konkurs serveriga ulanib bo‘lmadi');
  }
  if (res.status === 403) throw OFF();
  if (res.status === 404) throw AppError.notFound();
  if (!res.ok) throw AppError.serviceUnavailable('Konkurs serveri javob bermadi');
  return res;
}

async function json<T>(req: FastifyRequest, path: string, schema: z.ZodType<T>): Promise<T> {
  const res = await pass(req, path);
  const p = schema.safeParse(await res.json().catch(() => null));
  if (!p.success) throw AppError.serviceUnavailable('Konkurs javobi noto‘g‘ri formatda');
  return p.data;
}

export const konkursRoutes: FastifyPluginCallbackZod = (app, _opts, done) => {
  const view = requireRole(...KONKURS_VIEW_ROLES);
  const rl = { rateLimit: { max: 120, timeWindow: '1 minute' } };

  app.get(
    '/konkurs/status',
    {
      preHandler: view,
      config: rl,
      schema: { tags: ['konkurs'], response: { 200: konkursStatusSchema } },
    },
    (req) => json(req, '/status', konkursStatusSchema),
  );

  app.get(
    '/konkurs/participants',
    {
      preHandler: view,
      config: rl,
      schema: {
        tags: ['konkurs'],
        querystring: konkursListQuerySchema,
        response: { 200: konkursListSchema },
      },
    },
    (req) => {
      const q = new URLSearchParams({
        q: req.query.q,
        status: req.query.status,
        page: String(req.query.page),
        size: '30',
      });
      return json(req, `/participants?${q.toString()}`, konkursListSchema);
    },
  );

  app.get(
    '/konkurs/draws',
    {
      preHandler: view,
      config: rl,
      schema: { tags: ['konkurs'], response: { 200: konkursDrawsSchema } },
    },
    (req) => json(req, '/draws', konkursDrawsSchema),
  );

  /** Ishtirokchi rasmi (faqat rasm turidagi javob uzatiladi). */
  app.get(
    '/konkurs/photos/:id',
    {
      preHandler: view,
      config: { rateLimit: { max: 300, timeWindow: '1 minute' } },
      schema: {
        tags: ['konkurs'],
        params: z.object({ id: z.coerce.number().int().positive().max(9_999_999_999) }),
      },
    },
    async (req, reply) => {
      const res = await pass(req, `/photos/${String(req.params.id)}`);
      const type = res.headers.get('content-type') ?? '';
      if (!/^image\/(jpeg|png|webp)$/.test(type)) throw AppError.notFound();
      const buf = Buffer.from(await res.arrayBuffer());
      return reply.header('cache-control', 'private, max-age=300').type(type).send(buf);
    },
  );

  done();
};
