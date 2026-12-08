import {
  authTokenResponseSchema,
  authUserSchema,
  changePasswordRequestSchema,
  dealerApplicationRequestSchema,
  ErrorCode,
  loginRequestSchema,
  REFRESH_COOKIE,
  REFRESH_TOKEN_TTL_SEC,
  updateMeRequestSchema,
} from '@barff/shared';
import type { CookieSerializeOptions } from '@fastify/cookie';
import { eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { clientIp } from '../../lib/runtime';
import { Throttle } from '../../lib/throttle';
import { requireAuth } from '../../plugins/auth';
import {
  hashPassword,
  issueRefreshToken,
  loadAuthUser,
  pruneUserTokens,
  revokeAllUserTokens,
  revokeRefreshToken,
  rotateRefreshToken,
  touchLastSeen,
  verifyPassword,
} from './service';

export interface AuthRoutesOptions {
  /** Cookie `Secure` (productionda true; lokal http uchun false). */
  secureCookie: boolean;
  loginThrottle?: Throttle;
}

const okSchema = z.object({ ok: z.literal(true) });

function db(req: FastifyRequest) {
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();
  return database.db;
}

function clientInfo(req: FastifyRequest) {
  return { userAgent: req.headers['user-agent'], ip: clientIp(req) };
}

/**
 * Auth (docs/04, docs/07 §1).
 * Refresh cookie `brf_rt`: httpOnly, SameSite=Strict, path `/api` — JavaScript o'qiy olmaydi.
 */
export const authRoutes: FastifyPluginCallbackZod<AuthRoutesOptions> = (app, opts, done) => {
  const throttle = opts.loginThrottle ?? new Throttle();
  const cookieOpts: CookieSerializeOptions = {
    httpOnly: true,
    secure: opts.secureCookie,
    sameSite: 'strict',
    path: '/api',
    maxAge: REFRESH_TOKEN_TTL_SEC,
  };
  const setRefreshCookie = (reply: FastifyReply, token: string) =>
    reply.setCookie(REFRESH_COOKIE, token, cookieOpts);
  const clearRefreshCookie = (reply: FastifyReply) =>
    reply.clearCookie(REFRESH_COOKIE, { ...cookieOpts, maxAge: 0 });

  // Auth javoblari keshlanmaydi.
  app.addHook('onSend', async (_req, reply) => {
    void reply.header('cache-control', 'no-store');
  });

  app.post(
    '/auth/login',
    {
      schema: {
        tags: ['auth'],
        summary: 'Kirish (telefon + parol)',
        body: loginRequestSchema,
        response: { 200: authTokenResponseSchema },
      },
      // IP bo'yicha qo'shimcha chegara; asosiy himoya — IP+telefon throttle (5 xato → 15 daq).
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const { phone, password } = req.body;
      const key = `${clientIp(req)}|${phone}`;
      const check = throttle.check(key);
      if (!check.allowed) {
        void reply.header('retry-after', String(check.retryAfterSec));
        throw new AppError(
          429,
          ErrorCode.RATE_LIMITED,
          "Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring.",
          { retryAfterSec: check.retryAfterSec },
        );
      }

      const d = db(req);
      const [user] = await d
        .select({ id: s.users.id, passwordHash: s.users.passwordHash, isActive: s.users.isActive })
        .from(s.users)
        .where(eq(s.users.phone, phone))
        .limit(1);

      const ok = await verifyPassword(password, user?.passwordHash ?? null);
      if (!user || !ok) {
        const after = throttle.fail(key);
        req.log.warn(
          { phoneTail: phone.slice(-4), blocked: !after.allowed },
          'login: xato urinish',
        );
        throw new AppError(401, ErrorCode.INVALID_CREDENTIALS, "Telefon yoki parol noto'g'ri");
      }
      throttle.reset(key);
      if (!user.isActive) {
        throw new AppError(
          403,
          ErrorCode.ACCOUNT_DISABLED,
          'Hisob bloklangan. Admin bilan bog‘laning.',
        );
      }

      await pruneUserTokens(d, user.id);
      const refresh = await issueRefreshToken(d, app.tokens, user.id, clientInfo(req));
      await touchLastSeen(d, user.id);
      const authUser = await loadAuthUser(d, user.id);
      if (!authUser) throw AppError.unauthorized();
      setRefreshCookie(reply, refresh);
      return {
        accessToken: await app.tokens.signAccess({ sub: authUser.id, role: authUser.role }),
        expiresIn: app.tokens.accessTtl,
        user: authUser,
      };
    },
  );

  app.post(
    '/auth/refresh',
    {
      schema: {
        tags: ['auth'],
        summary: 'Access tokenni yangilash (cookie → yangi access, refresh almashadi)',
        response: { 200: authTokenResponseSchema },
      },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const raw = req.cookies[REFRESH_COOKIE];
      if (!raw) throw AppError.unauthorized('Sessiya topilmadi');
      const d = db(req);
      const res = await rotateRefreshToken(d, app.tokens, raw, clientInfo(req));
      if (!res.ok) {
        if (res.reason === 'reused') {
          req.log.warn(
            'refresh: bekor qilingan token qayta ishlatildi — barcha sessiyalar yopildi',
          );
        }
        clearRefreshCookie(reply);
        throw AppError.unauthorized('Sessiya tugagan. Qayta kiring.');
      }
      const authUser = await loadAuthUser(d, res.userId);
      if (!authUser) throw AppError.unauthorized();
      await touchLastSeen(d, res.userId);
      setRefreshCookie(reply, res.token);
      return {
        accessToken: await app.tokens.signAccess({ sub: authUser.id, role: authUser.role }),
        expiresIn: app.tokens.accessTtl,
        user: authUser,
      };
    },
  );

  app.post(
    '/auth/logout',
    {
      schema: { tags: ['auth'], summary: 'Chiqish', response: { 200: okSchema } },
    },
    async (req, reply) => {
      const raw = req.cookies[REFRESH_COOKIE];
      if (raw && req.server.database) await revokeRefreshToken(db(req), app.tokens, raw);
      clearRefreshCookie(reply);
      return { ok: true as const };
    },
  );

  app.get(
    '/auth/me',
    {
      schema: { tags: ['auth'], summary: 'Joriy foydalanuvchi', response: { 200: authUserSchema } },
      preHandler: requireAuth({ allowPasswordChange: true }),
    },
    async (req) => {
      const user = await loadAuthUser(db(req), req.auth?.userId ?? 0);
      if (!user) throw AppError.unauthorized();
      return user;
    },
  );

  app.patch(
    '/auth/me',
    {
      schema: {
        tags: ['auth'],
        summary: 'Sozlamalar (til)',
        body: updateMeRequestSchema,
        response: { 200: authUserSchema },
      },
      preHandler: requireAuth({ allowPasswordChange: true }),
    },
    async (req) => {
      const userId = req.auth?.userId ?? 0;
      await db(req).update(s.users).set({ locale: req.body.locale }).where(eq(s.users.id, userId));
      const user = await loadAuthUser(db(req), userId);
      if (!user) throw AppError.unauthorized();
      return user;
    },
  );

  app.post(
    '/auth/change-password',
    {
      schema: {
        tags: ['auth'],
        summary: 'Parolni almashtirish (boshqa sessiyalar yopiladi)',
        body: changePasswordRequestSchema,
        response: { 200: okSchema },
      },
      preHandler: requireAuth({ allowPasswordChange: true }),
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req) => {
      const userId = req.auth?.userId ?? 0;
      const key = `pw|${String(userId)}`;
      const check = throttle.check(key);
      if (!check.allowed) {
        throw new AppError(429, ErrorCode.RATE_LIMITED, "Juda ko'p urinish", {
          retryAfterSec: check.retryAfterSec,
        });
      }
      const d = db(req);
      const [user] = await d
        .select({ passwordHash: s.users.passwordHash })
        .from(s.users)
        .where(eq(s.users.id, userId))
        .limit(1);
      if (!(await verifyPassword(req.body.currentPassword, user?.passwordHash ?? null))) {
        throttle.fail(key);
        throw AppError.badRequest("Joriy parol noto'g'ri", { field: 'currentPassword' });
      }
      throttle.reset(key);
      await d
        .update(s.users)
        .set({ passwordHash: await hashPassword(req.body.newPassword), mustChangePassword: false })
        .where(eq(s.users.id, userId));
      const raw = req.cookies[REFRESH_COOKIE];
      await revokeAllUserTokens(d, userId, raw ? app.tokens.hashRefresh(raw) : undefined);
      req.log.info({ userId }, 'parol almashtirildi');
      return { ok: true as const };
    },
  );

  app.post(
    '/public/dealer-application',
    {
      schema: {
        tags: ['auth'],
        summary: "Diler bo'lish arizasi (portal)",
        body: dealerApplicationRequestSchema,
        response: { 201: okSchema },
      },
      config: { rateLimit: { max: 5, timeWindow: '1 hour' } },
    },
    async (req, reply) => {
      const b = req.body;
      // Bot tuzog'i to'ldirilgan — jimgina "qabul qilindi" (botga signal bermaymiz).
      if (!b.website) {
        await db(req)
          .insert(s.dealerApplications)
          .values({
            companyName: b.companyName,
            contactName: b.contactName,
            phone: b.phone,
            region: `${b.region}, ${b.district}`,
            message: b.message ?? null,
          });
      }
      return reply.status(201).send({ ok: true as const });
    },
  );

  done();
};
