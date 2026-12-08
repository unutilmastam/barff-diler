import { ErrorCode, type Role } from '@barff/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import fp from 'fastify-plugin';
import * as s from '../db/schema';
import { AppError } from '../lib/errors';
import type { TokenService } from '../lib/tokens';

/** Tekshirilgan foydalanuvchi — har bir himoyalangan so'rovda `req.auth`. */
export interface AuthContext {
  userId: number;
  publicId: string;
  role: Role;
  /** DEALER uchun — o'z kompaniyasi (ma'lumot darajasidagi filtr), boshqalarda null. */
  dealerId: number | null;
  mustChangePassword: boolean;
}

declare module 'fastify' {
  interface FastifyInstance {
    tokens: TokenService;
  }
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}

export function bearerToken(req: FastifyRequest): string | null {
  const h = req.headers.authorization;
  if (!h) return null;
  const m = /^Bearer\s+([\w.-]+)$/i.exec(h);
  return m?.[1] ?? null;
}

/** Access tokenni tekshiradi va foydalanuvchini bazadan oladi (bloklangan/rol o'zgargan — 401). */
export async function authenticate(req: FastifyRequest): Promise<AuthContext> {
  if (req.auth) return req.auth;
  const token = bearerToken(req);
  if (!token) throw AppError.unauthorized();
  const claims = await req.server.tokens.verifyAccess(token);
  if (!claims) throw AppError.unauthorized('Sessiya muddati tugagan');
  const database = req.server.database;
  if (!database) throw AppError.serviceUnavailable();

  const [row] = await database.db
    .select({
      id: s.users.id,
      publicId: s.users.publicId,
      role: s.users.role,
      isActive: s.users.isActive,
      mustChangePassword: s.users.mustChangePassword,
      dealerId: s.dealerMembers.dealerId,
    })
    .from(s.users)
    .leftJoin(s.dealerMembers, eq(s.dealerMembers.userId, s.users.id))
    .where(eq(s.users.publicId, claims.sub))
    .limit(1);

  if (!row || !row.isActive || row.role !== claims.role) {
    throw AppError.unauthorized('Sessiya yaroqsiz');
  }
  if (row.role === 'DEALER' && row.dealerId === null) {
    // Diler foydalanuvchisi kompaniyaga bog'lanmagan — hech narsa ko'rmasin.
    throw AppError.forbidden('Diler kompaniyasiga biriktirilmagan');
  }
  const auth: AuthContext = {
    userId: row.id,
    publicId: row.publicId,
    role: row.role,
    dealerId: row.dealerId,
    mustChangePassword: row.mustChangePassword,
  };
  req.auth = auth;
  return auth;
}

export interface RequireAuthOptions {
  /** Parol almashtirish majburiy bo'lsa ham ruxsat (me, change-password, logout). */
  allowPasswordChange?: boolean;
}

/** Har qanday kirgan foydalanuvchi. */
export function requireAuth(opts: RequireAuthOptions = {}): preHandlerAsyncHookHandler {
  return async (req) => {
    const auth = await authenticate(req);
    if (auth.mustChangePassword && !opts.allowPasswordChange) {
      throw new AppError(403, ErrorCode.PASSWORD_CHANGE_REQUIRED, 'Avval parolni almashtiring');
    }
  };
}

/** RBAC (docs/02 §5) — faqat serverda. Ro'yxatdagi rollardan biri bo'lishi shart. */
export function requireRole(...roles: readonly Role[]): preHandlerAsyncHookHandler {
  if (roles.length === 0) throw new Error('requireRole: kamida bitta rol');
  const check = requireAuth();
  return async function (this: FastifyInstance, req, reply) {
    await check.call(this, req, reply);
    const auth = req.auth;
    if (!auth || !roles.includes(auth.role)) throw AppError.forbidden();
  };
}

export const authPlugin = fp(
  (app: FastifyInstance, opts: { tokens: TokenService }, done) => {
    app.decorate('tokens', opts.tokens);
    app.decorateRequest('auth', null);
    done();
  },
  { name: 'auth' },
);
