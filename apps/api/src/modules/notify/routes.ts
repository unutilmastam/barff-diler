import {
  meTelegramLinkSchema,
  meTelegramSchema,
  notificationListSchema,
  notificationQuerySchema,
  notificationsReadSchema,
  pushConfigSchema,
  pushSubscribeSchema,
  pushUnsubscribeSchema,
  TELEGRAM_KEY_ROLES,
  telegramLinkedUserListSchema,
  telegramPersonalRouteSchema,
  telegramPersonalRoutesInput,
  telegramPurgeSchema,
  telegramRoleKeyListSchema,
  telegramRoleKeySchema,
  telegramGroupCodeInput,
  telegramGroupCodeSchema,
  telegramRouteSchema,
  telegramRoutesInput,
  telegramStatusSchema,
  telegramTestSchema,
  telegramTokenSchema,
} from '@barff/shared';
import { and, count, desc, eq, inArray, isNull, lt } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import type { TgUpdate } from '../../lib/telegram-api';
import type { WebPushSender } from '../../lib/web-push';
import { requireAuth, requireRole } from '../../plugins/auth';
import type { TelegramBotService } from './bot';
import type { NotifyDispatcher } from './dispatcher';

/**
 * Bildirishnomalar (docs/04 "Fayllar va bildirishnomalar") va Telegram bot (docs/12 §6).
 * `/telegram/webhook` va `/cron/tick` — o'z kaliti bilan (JWT emas).
 */

export interface NotifyRoutesOptions {
  bot: TelegramBotService | null;
  dispatcher: NotifyDispatcher | null;
  push: WebPushSender | null;
  cronKey: string | null;
  /** Cron: obuna eslatmalari, bildirishnoma eslatmalari, kuzatuv, yuborish. */
  cronTick: (() => Promise<Record<string, unknown>>) | null;
}

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

function authOf(req: FastifyRequest) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

function botOf(bot: TelegramBotService | null): TelegramBotService {
  if (!bot) throw AppError.serviceUnavailable();
  return bot;
}

/** Telegram yangilanishi (qolgan maydonlar ixtiyoriy, ishlatilishida tekshiriladi). */
function isUpdate(v: unknown): v is TgUpdate {
  return typeof v === 'object' && v !== null && 'update_id' in v && typeof v.update_id === 'number';
}

const sameSecret = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export const notifyRoutes: FastifyPluginCallbackZod<NotifyRoutesOptions> = (app, opts, done) => {
  /* ---------------------------------------------------------------- ilova ichidagi */

  app.get(
    '/notifications',
    {
      preHandler: requireAuth(),
      schema: {
        tags: ['notifications'],
        summary: 'Qo‘ng‘iroqcha: oxirgi bildirishnomalar va o‘qilmaganlar soni',
        querystring: notificationQuerySchema,
        response: { 200: notificationListSchema },
      },
    },
    async (req) => {
      const auth = authOf(req);
      const rows = await db(req)
        .select({ n: s.notifications, orderId: s.orders.publicId })
        .from(s.notifications)
        .leftJoin(s.orders, eq(s.orders.id, s.notifications.orderId))
        .where(
          and(
            eq(s.notifications.userId, auth.userId),
            req.query.before ? lt(s.notifications.id, req.query.before) : undefined,
          ),
        )
        .orderBy(desc(s.notifications.id))
        .limit(req.query.limit);
      const [unread] = await db(req)
        .select({ n: count() })
        .from(s.notifications)
        .where(and(eq(s.notifications.userId, auth.userId), isNull(s.notifications.readAt)));
      return {
        items: rows.map((r) => ({
          id: r.n.id,
          type: r.n.type,
          title: r.n.title,
          body: r.n.body,
          orderId: r.orderId,
          readAt: r.n.readAt?.toISOString() ?? null,
          createdAt: r.n.createdAt.toISOString(),
        })),
        unread: unread?.n ?? 0,
      };
    },
  );

  app.post(
    '/notifications/read',
    {
      preHandler: requireAuth(),
      schema: {
        tags: ['notifications'],
        summary: 'O‘qildi: `{ids}` yoki `{all: true}`',
        body: notificationsReadSchema,
      },
    },
    async (req, reply) => {
      const auth = authOf(req);
      const body = req.body;
      await db(req)
        .update(s.notifications)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(s.notifications.userId, auth.userId),
            isNull(s.notifications.readAt),
            'ids' in body ? inArray(s.notifications.id, body.ids) : undefined,
          ),
        );
      return reply.code(204).send();
    },
  );

  /* ---------------------------------------------------------------- web-push */

  app.get(
    '/push/config',
    {
      preHandler: requireAuth(),
      schema: {
        tags: ['notifications'],
        summary: 'VAPID ochiq kaliti (yo‘q — push o‘chiq)',
        response: { 200: pushConfigSchema },
      },
    },
    () => ({ publicKey: opts.push?.publicKey ?? null }),
  );

  app.post(
    '/push/subscribe',
    {
      preHandler: requireAuth(),
      schema: {
        tags: ['notifications'],
        summary: 'Push obunasi (brauzer PushSubscription)',
        body: pushSubscribeSchema,
      },
    },
    async (req, reply) => {
      const auth = authOf(req);
      const ua = (req.headers['user-agent'] ?? '').slice(0, 255);
      const values = {
        userId: auth.userId,
        p256dh: req.body.keys.p256dh,
        auth: req.body.keys.auth,
        userAgent: ua || null,
      };
      // Bir qurilmada boshqa foydalanuvchi kirsa — obuna unga o'tadi.
      await db(req)
        .insert(s.pushSubscriptions)
        .values({ endpoint: req.body.endpoint, ...values })
        .onDuplicateKeyUpdate({ set: values });
      return reply.code(204).send();
    },
  );

  app.delete(
    '/push/subscribe',
    {
      preHandler: requireAuth(),
      schema: {
        tags: ['notifications'],
        summary: 'Push obunasini o‘chirish',
        body: pushUnsubscribeSchema,
      },
    },
    async (req, reply) => {
      const auth = authOf(req);
      await db(req)
        .delete(s.pushSubscriptions)
        .where(
          and(
            eq(s.pushSubscriptions.endpoint, req.body.endpoint),
            eq(s.pushSubscriptions.userId, auth.userId),
          ),
        );
      return reply.code(204).send();
    },
  );

  /* ---------------------------------------------------------------- Telegram: admin */

  const admin = requireRole('ADMIN');

  app.get(
    '/admin/telegram',
    {
      preHandler: admin,
      schema: {
        tags: ['telegram'],
        summary: 'Bot holati, guruhlar, navbat (tokensiz)',
        response: { 200: telegramStatusSchema },
      },
    },
    () => botOf(opts.bot).status(),
  );

  app.put(
    '/admin/telegram/token',
    {
      preHandler: admin,
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['telegram'],
        summary: 'Tokenni ulash: getMe → setWebhook (+secret) → setMyCommands',
        body: telegramTokenSchema,
        response: { 200: telegramStatusSchema },
      },
    },
    (req) => botOf(opts.bot).connect(authOf(req), req.body.token, req.ip),
  );

  app.delete(
    '/admin/telegram/token',
    {
      preHandler: admin,
      schema: {
        tags: ['telegram'],
        summary: 'Botni uzish (deleteWebhook, token o‘chiriladi)',
        response: { 200: telegramStatusSchema },
      },
    },
    (req) => botOf(opts.bot).disconnect(authOf(req), req.ip),
  );

  app.post(
    '/admin/telegram/test',
    {
      preHandler: admin,
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['telegram'],
        summary: 'Sinov xabari (guruh yoki o‘zingizga)',
        body: telegramTestSchema,
        response: { 200: z.object({ sent: z.number().int() }) },
      },
    },
    (req) => botOf(opts.bot).test(authOf(req), req.body.purpose),
  );

  app.post(
    '/admin/telegram/group-code',
    {
      preHandler: admin,
      schema: {
        tags: ['telegram'],
        summary: 'Guruhni ulash kodi (`/ulash KOD`, 60 daqiqa)',
        body: telegramGroupCodeInput,
        response: { 200: telegramGroupCodeSchema },
      },
    },
    (req) => botOf(opts.bot).groupCode(req.body.purpose),
  );

  app.delete(
    '/admin/telegram/chats/:id',
    {
      preHandler: admin,
      schema: {
        tags: ['telegram'],
        summary: 'Guruh/chatni uzish',
        params: z.object({ id: z.coerce.number().int().positive() }),
      },
    },
    async (req, reply) => {
      await botOf(opts.bot).deleteChat(req.params.id);
      return reply.code(204).send();
    },
  );

  app.get(
    '/admin/telegram/routes',
    {
      preHandler: admin,
      schema: {
        tags: ['telegram'],
        summary: 'Hodisa → guruh sozlamasi',
        response: { 200: z.array(telegramRouteSchema) },
      },
    },
    () => botOf(opts.bot).routes(),
  );

  app.put(
    '/admin/telegram/routes',
    {
      preHandler: admin,
      schema: {
        tags: ['telegram'],
        summary: 'Hodisa → guruh sozlamasini saqlash',
        body: telegramRoutesInput,
        response: { 200: z.array(telegramRouteSchema) },
      },
    },
    (req) => botOf(opts.bot).setRoutes(req.body.routes),
  );

  /* ---------------------------------------------------------------- Telegram: rol kalitlari (B27) */

  app.get(
    '/admin/telegram/keys',
    {
      preHandler: admin,
      schema: {
        tags: ['telegram'],
        summary: 'Hodim turi kalitlari (admin, agent, ombor, kuryer)',
        response: { 200: telegramRoleKeyListSchema },
      },
    },
    async (_req, reply) => {
      reply.header('cache-control', 'no-store');
      return botOf(opts.bot).roleKeys();
    },
  );

  app.post(
    '/admin/telegram/keys/:role',
    {
      preHandler: admin,
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        tags: ['telegram'],
        summary: 'Kalitni yaratish/yangilash (eski kalit ishlamaydi, bog‘lanishlar saqlanadi)',
        params: z.object({ role: z.enum(TELEGRAM_KEY_ROLES) }),
        response: { 200: telegramRoleKeySchema },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'no-store');
      return botOf(opts.bot).rotateKey(authOf(req), req.params.role, req.ip);
    },
  );

  app.get(
    '/admin/telegram/users',
    {
      preHandler: admin,
      schema: {
        tags: ['telegram'],
        summary: 'Telegramga ulangan hodimlar',
        response: { 200: telegramLinkedUserListSchema },
      },
    },
    () => botOf(opts.bot).linkedUsers(),
  );

  app.delete(
    '/admin/telegram/users/:id',
    {
      preHandler: admin,
      schema: {
        tags: ['telegram'],
        summary: 'Hodimning Telegram bog‘lanishini uzish',
        params: z.object({ id: z.string().min(1).max(40) }),
      },
    },
    async (req, reply) => {
      await botOf(opts.bot).unlinkUser(authOf(req), req.params.id, req.ip);
      return reply.code(204).send();
    },
  );

  app.get(
    '/admin/telegram/personal-routes',
    {
      preHandler: admin,
      schema: {
        tags: ['telegram'],
        summary: 'Shaxsiy xabarlar: hodisa → hodim turi',
        response: { 200: z.array(telegramPersonalRouteSchema) },
      },
    },
    () => botOf(opts.bot).personalRoutes(),
  );

  app.put(
    '/admin/telegram/personal-routes',
    {
      preHandler: admin,
      schema: {
        tags: ['telegram'],
        summary: 'Shaxsiy xabarlar sozlamasini saqlash',
        body: telegramPersonalRoutesInput,
        response: { 200: z.array(telegramPersonalRouteSchema) },
      },
    },
    (req) => botOf(opts.bot).setPersonalRoutes(req.body.routes),
  );

  app.post(
    '/admin/telegram/purge',
    {
      preHandler: admin,
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['telegram'],
        summary: 'Bot yuborgan bildirishnomalarni o‘chirish (oxirgi 47 soat)',
        response: { 200: telegramPurgeSchema },
      },
    },
    (req) => botOf(opts.bot).purge(authOf(req), req.ip),
  );

  /* ---------------------------------------------------------------- Telegram: foydalanuvchi */

  app.get(
    '/me/telegram',
    {
      preHandler: requireAuth(),
      schema: {
        tags: ['telegram'],
        summary: 'Mening Telegram hisobim',
        response: { 200: meTelegramSchema },
      },
    },
    (req) => botOf(opts.bot).me(authOf(req)),
  );

  app.post(
    '/me/telegram/link',
    {
      preHandler: requireAuth(),
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['telegram'],
        summary: 'Deep link (`t.me/<bot>?start=<kod>`, 10 daqiqa)',
        response: { 200: meTelegramLinkSchema },
      },
    },
    (req) => botOf(opts.bot).link(authOf(req)),
  );

  app.delete(
    '/me/telegram',
    { preHandler: requireAuth(), schema: { tags: ['telegram'], summary: 'Telegramni uzish' } },
    async (req, reply) => {
      await botOf(opts.bot).unlink(authOf(req));
      return reply.code(204).send();
    },
  );

  /* ---------------------------------------------------------------- Telegram webhook */

  app.post(
    '/telegram/webhook',
    {
      // Telegram serverlari — umumiy IP chegarasi emas.
      config: { rateLimit: false },
      bodyLimit: 256 * 1024,
      schema: {
        tags: ['telegram'],
        summary: 'Telegram webhook (X-Telegram-Bot-Api-Secret-Token)',
        hide: true,
      },
    },
    async (req, reply) => {
      const bot = opts.bot;
      const header = req.headers['x-telegram-bot-api-secret-token'];
      if (!bot || !(await bot.verifySecret(typeof header === 'string' ? header : undefined))) {
        return reply.code(401).send({ ok: false });
      }
      const update: unknown = req.body;
      if (!isUpdate(update)) return reply.code(200).send({ ok: true });
      await bot.handleUpdate(update);
      return reply.code(200).send({ ok: true });
    },
  );

  /* ---------------------------------------------------------------- cron */

  const tick = async (req: FastifyRequest) => {
    const key = req.headers['x-cron-key'];
    if (!opts.cronKey || !opts.cronTick) throw AppError.notFound();
    if (typeof key !== 'string' || !sameSecret(key, opts.cronKey)) throw AppError.unauthorized();
    return opts.cronTick();
  };

  app.post(
    '/cron/tick',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['cron'],
        summary: 'cPanel cron (X-Cron-Key): navbat, eslatmalar',
        hide: true,
      },
    },
    (req) => tick(req),
  );
  app.get(
    '/cron/tick',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { tags: ['cron'], summary: 'cron (GET — wget/curl uchun)', hide: true },
    },
    (req) => tick(req),
  );

  done();
};
