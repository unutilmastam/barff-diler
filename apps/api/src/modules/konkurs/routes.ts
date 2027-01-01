/**
 * B118: Konkurs (BARFF Grand Giveaway) — admin ilovasida faqat ko'rish.
 * Ma'lumot konkurs serveridan SMY Control orqali (imzolangan) keladi; SMY'da "Admin ilovasiga
 * chiqarish" yoqilmagan bo'lsa — 403. Rol: ADMIN, OWNER, MANAGER. Obuna middleware'i — app.ts global.
 */
import {
  KONKURS_EDIT_ROLES,
  KONKURS_ADMIN_SETTINGS_KEYS_SAFE,
  KONKURS_VIEW_ROLES,
  konkursAdminSettingsPatchSchema,
  konkursBroadcastInputSchema,
  konkursBroadcastsSchema,
  konkursModerateSchema,
  konkursSettingsViewSchema,
  konkursPrizeInputSchema,
  konkursPrizesSchema,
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

/** SMY orqali konkurs serveriga so'rov; JSON javob bo'lsa — sxema bilan tekshiriladi. */
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
async function pass(
  req: FastifyRequest,
  path: string,
  method: Method = 'GET',
  body?: Record<string, unknown>,
): Promise<Response> {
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
    res = await smy.konkurs(path, actor, method, body);
  } catch {
    throw AppError.serviceUnavailable('Konkurs serveriga ulanib bo‘lmadi');
  }
  if (res.status === 403) throw OFF();
  if (res.status === 404) throw AppError.notFound();
  if (res.status === 400 || res.status === 409) {
    const e = (await res.json().catch(() => null)) as { message?: unknown } | null;
    const msg = typeof e?.message === 'string' ? e.message.slice(0, 200) : 'Noto‘g‘ri ma’lumot';
    throw res.status === 409 ? AppError.conflict(msg) : AppError.badRequest(msg);
  }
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
      // B122: bo'sh qiymat yuborilmaydi — «Hammasi» (status='') konkurs serverida xato bermasin
      const q = new URLSearchParams({ page: String(req.query.page), size: '30' });
      if (req.query.q) q.set('q', req.query.q);
      if (req.query.status) q.set('status', req.query.status);
      return json(req, `/participants?${q.toString()}`, konkursListSchema);
    },
  );

  const idParams = z.object({ id: z.coerce.number().int().positive().max(9_999_999_999) });
  const okSchema = z.object({ ok: z.literal(true) });

  /** B119: sovg'alar — ro'yxat, rasm, qo'shish/tahrir/o'chirish (ADMIN, OWNER). */
  app.get(
    '/konkurs/prizes',
    {
      preHandler: view,
      config: rl,
      schema: { tags: ['konkurs'], response: { 200: konkursPrizesSchema } },
    },
    (req) => json(req, '/prizes', konkursPrizesSchema),
  );

  app.get(
    '/konkurs/prizes/:id/image',
    {
      preHandler: view,
      config: { rateLimit: { max: 300, timeWindow: '1 minute' } },
      schema: { tags: ['konkurs'], params: idParams },
    },
    async (req, reply) => {
      const res = await pass(req, `/prizes/${String(req.params.id)}/image`);
      if (res.headers.get('content-type') !== 'image/jpeg') throw AppError.notFound();
      const buf = Buffer.from(await res.arrayBuffer());
      return reply.header('cache-control', 'private, max-age=300').type('image/jpeg').send(buf);
    },
  );

  const edit = requireRole(...KONKURS_EDIT_ROLES);
  const wrl = { rateLimit: { max: 30, timeWindow: '1 minute' } };
  const bodyLimit = 3 * 1024 * 1024;

  app.post(
    '/konkurs/prizes',
    {
      preHandler: edit,
      config: wrl,
      bodyLimit,
      schema: {
        tags: ['konkurs'],
        body: konkursPrizeInputSchema.required({ imageBase64: true }),
        response: { 200: okSchema },
      },
    },
    async (req) => {
      await pass(req, '/prizes', 'POST', req.body);
      return { ok: true as const };
    },
  );

  app.put(
    '/konkurs/prizes/:id',
    {
      preHandler: edit,
      config: wrl,
      bodyLimit,
      schema: {
        tags: ['konkurs'],
        params: idParams,
        body: konkursPrizeInputSchema,
        response: { 200: okSchema },
      },
    },
    async (req) => {
      await pass(req, `/prizes/${String(req.params.id)}`, 'PUT', req.body);
      return { ok: true as const };
    },
  );

  app.delete(
    '/konkurs/prizes/:id',
    {
      preHandler: edit,
      config: wrl,
      schema: { tags: ['konkurs'], params: idParams, response: { 200: okSchema } },
    },
    async (req) => {
      await pass(req, `/prizes/${String(req.params.id)}`, 'DELETE');
      return { ok: true as const };
    },
  );

  /** B121: ishtirokchi holati — tasdiqlash / shubhali / rad etish (ixtiyoriy — botda xabar). */
  app.post(
    '/konkurs/participants/:id/status',
    {
      preHandler: edit,
      config: wrl,
      schema: {
        tags: ['konkurs'],
        params: idParams,
        body: konkursModerateSchema,
        response: { 200: okSchema },
      },
    },
    async (req) => {
      await pass(req, `/participants/${String(req.params.id)}/status`, 'POST', req.body);
      return { ok: true as const };
    },
  );

  /** B121: ishtirokchini o'chirish (qaytadan qatnasha oladi). */
  app.delete(
    '/konkurs/participants/:id',
    {
      preHandler: edit,
      config: wrl,
      schema: {
        tags: ['konkurs'],
        params: idParams,
        querystring: z.object({ notify: z.enum(['0', '1']).default('0') }),
        response: { 200: okSchema },
      },
    },
    async (req) => {
      const q = req.query.notify === '1' ? '?notify=1' : '';
      await pass(req, `/participants/${String(req.params.id)}${q}`, 'DELETE');
      return { ok: true as const };
    },
  );

  /** B121: botda e'lon. */
  app.get(
    '/konkurs/broadcasts',
    {
      preHandler: edit,
      config: rl,
      schema: { tags: ['konkurs'], response: { 200: konkursBroadcastsSchema } },
    },
    async (req) => {
      const res = await pass(req, '/broadcasts');
      const raw = (await res.json().catch(() => null)) as { items?: unknown[] } | null;
      const items = (raw?.items ?? []).map((x) => {
        const o = x as Record<string, unknown>;
        const iso = (v: unknown) => {
          if (typeof v !== 'string' && typeof v !== 'number') return null;
          const d = new Date(v);
          return Number.isNaN(d.getTime()) ? null : d.toISOString();
        };
        return { ...o, createdAt: iso(o.createdAt) ?? '', finishedAt: iso(o.finishedAt) };
      });
      const p = konkursBroadcastsSchema.safeParse({ items });
      if (!p.success) throw AppError.serviceUnavailable('Konkurs javobi noto‘g‘ri formatda');
      return p.data;
    },
  );

  app.post(
    '/konkurs/broadcasts',
    {
      preHandler: edit,
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['konkurs'],
        body: konkursBroadcastInputSchema,
        response: { 200: z.object({ id: z.number(), total: z.number() }) },
      },
    },
    (req) =>
      pass(req, '/broadcasts', 'POST', req.body).then(async (res) => {
        const p = z
          .object({ id: z.number(), total: z.number() })
          .safeParse(await res.json().catch(() => null));
        if (!p.success) throw AppError.serviceUnavailable('Konkurs javobi noto‘g‘ri formatda');
        return p.data;
      }),
  );

  app.post(
    '/konkurs/broadcasts/:id/stop',
    {
      preHandler: edit,
      config: wrl,
      schema: { tags: ['konkurs'], params: idParams, response: { 200: okSchema } },
    },
    async (req) => {
      await pass(req, `/broadcasts/${String(req.params.id)}/stop`, 'POST', {});
      return { ok: true as const };
    },
  );

  /** B121: konkurs nomi, sanalari, matnlari, to'xtatish. Bot tokeni/AI kaliti — faqat SMY'da. */
  const settingsView = async (req: FastifyRequest) => {
    const res = await pass(req, '/settings');
    const raw = (await res.json().catch(() => null)) as {
      settings?: Record<string, unknown>;
      bot?: unknown;
    } | null;
    const settings = Object.fromEntries(
      KONKURS_ADMIN_SETTINGS_KEYS_SAFE.map((k) => [k, raw?.settings?.[k]]),
    );
    const p = konkursSettingsViewSchema.safeParse({ settings, bot: raw?.bot });
    if (!p.success) throw AppError.serviceUnavailable('Konkurs javobi noto‘g‘ri formatda');
    return p.data;
  };
  app.get(
    '/konkurs/settings',
    {
      preHandler: edit,
      config: rl,
      schema: { tags: ['konkurs'], response: { 200: konkursSettingsViewSchema } },
    },
    (req) => settingsView(req),
  );
  app.put(
    '/konkurs/settings',
    {
      preHandler: edit,
      config: wrl,
      schema: {
        tags: ['konkurs'],
        body: konkursAdminSettingsPatchSchema,
        response: { 200: konkursSettingsViewSchema },
      },
    },
    async (req) => {
      await pass(req, '/settings', 'PUT', req.body);
      return settingsView(req);
    },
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
