import type { AuthUser } from '@barff/shared';
import { REFRESH_TOKEN_TTL_SEC } from '@barff/shared';
import bcrypt from 'bcryptjs';
import { and, eq, isNull, lt, ne, or, sql } from 'drizzle-orm';
import type { Db, DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import type { TokenService } from '../../lib/tokens';

export const BCRYPT_COST = 11; // docs/07 §1

/** Mavjud bo'lmagan foydalanuvchi uchun ham bcrypt bajariladi — vaqt bo'yicha farq qilmasin. */
const DUMMY_HASH = bcrypt.hashSync('barff-dummy-password', BCRYPT_COST);

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export async function verifyPassword(password: string, hash: string | null): Promise<boolean> {
  const ok = await bcrypt.compare(password, hash ?? DUMMY_HASH);
  return hash !== null && ok;
}

/** Foydalanuvchi ma'lumoti (frontend uchun, ichki id'larsiz). */
export async function loadAuthUser(db: Db, userId: number): Promise<AuthUser | null> {
  const [row] = await db
    .select({
      publicId: s.users.publicId,
      phone: s.users.phone,
      fullName: s.users.fullName,
      role: s.users.role,
      locale: s.users.locale,
      mustChangePassword: s.users.mustChangePassword,
      dealerPublicId: s.dealers.publicId,
      companyName: s.dealers.companyName,
      isOwner: s.dealerMembers.isOwner,
    })
    .from(s.users)
    .leftJoin(s.dealerMembers, eq(s.dealerMembers.userId, s.users.id))
    .leftJoin(s.dealers, eq(s.dealers.id, s.dealerMembers.dealerId))
    .where(eq(s.users.id, userId))
    .limit(1);
  if (!row) return null;
  return {
    id: row.publicId,
    phone: row.phone,
    fullName: row.fullName,
    role: row.role,
    locale: row.locale,
    mustChangePassword: row.mustChangePassword,
    dealer:
      row.dealerPublicId && row.companyName
        ? { id: row.dealerPublicId, companyName: row.companyName, isOwner: row.isOwner ?? false }
        : null,
  };
}

export interface ClientInfo {
  userAgent: string | undefined;
  ip: string;
}

/** Yangi refresh token yozadi va xom qiymatini qaytaradi (cookie uchun). */
export async function issueRefreshToken(
  db: DbExecutor,
  tokens: TokenService,
  userId: number,
  client: ClientInfo,
): Promise<string> {
  const { token, hash } = tokens.newRefresh();
  await db.insert(s.refreshTokens).values({
    userId,
    tokenHash: hash,
    userAgent: client.userAgent?.slice(0, 255) ?? null,
    ip: client.ip.slice(0, 45),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SEC * 1000),
  });
  return token;
}

export type RotateResult =
  | { ok: true; userId: number; token: string }
  | { ok: false; reason: 'unknown' | 'expired' | 'reused' | 'inactive' };

/**
 * Refresh rotation (docs/07): eski token `revoked_at` bilan belgilanadi, yangisi beriladi.
 * Almashtirilgan token qayta kelsa — o'g'irlik: foydalanuvchining barcha sessiyalari yopiladi.
 */
export async function rotateRefreshToken(
  db: Db,
  tokens: TokenService,
  rawToken: string,
  client: ClientInfo,
): Promise<RotateResult> {
  const hash = tokens.hashRefresh(rawToken);
  const [row] = await db
    .select({
      id: s.refreshTokens.id,
      userId: s.refreshTokens.userId,
      expiresAt: s.refreshTokens.expiresAt,
      revokedAt: s.refreshTokens.revokedAt,
      isActive: s.users.isActive,
    })
    .from(s.refreshTokens)
    .innerJoin(s.users, eq(s.users.id, s.refreshTokens.userId))
    .where(eq(s.refreshTokens.tokenHash, hash))
    .limit(1);

  if (!row) return { ok: false, reason: 'unknown' };
  if (row.revokedAt) {
    await revokeAllUserTokens(db, row.userId);
    return { ok: false, reason: 'reused' };
  }
  if (row.expiresAt.getTime() <= Date.now()) return { ok: false, reason: 'expired' };
  if (!row.isActive) {
    await revokeAllUserTokens(db, row.userId);
    return { ok: false, reason: 'inactive' };
  }

  return db.transaction(async (tx) => {
    const [upd] = await tx
      .update(s.refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(s.refreshTokens.id, row.id), isNull(s.refreshTokens.revokedAt)));
    // Parallel so'rov allaqachon almashtirgan — bu so'rov rad etiladi (o'g'irlik emas).
    if (upd.affectedRows !== 1) return { ok: false as const, reason: 'unknown' as const };
    const token = await issueRefreshToken(tx, tokens, row.userId, client);
    return { ok: true as const, userId: row.userId, token };
  });
}

/**
 * Aniq bekor qilish (logout, parol almashtirish, bloklash) — yozuv O'CHIRILADI.
 * `revoked_at` faqat rotation uchun: shunda bekor qilingan token qayta kelsa — bu aniq o'g'irlik.
 */
export async function revokeRefreshToken(db: Db, tokens: TokenService, rawToken: string) {
  await db
    .delete(s.refreshTokens)
    .where(eq(s.refreshTokens.tokenHash, tokens.hashRefresh(rawToken)));
}

/** Barcha sessiyalar (ixtiyoriy: joriy token bundan mustasno). */
export async function revokeAllUserTokens(db: Db, userId: number, exceptHash?: string) {
  await db
    .delete(s.refreshTokens)
    .where(
      and(
        eq(s.refreshTokens.userId, userId),
        exceptHash ? ne(s.refreshTokens.tokenHash, exceptHash) : undefined,
      ),
    );
}

/**
 * Eskirgan yozuvlarni tozalash (login paytida, faqat shu foydalanuvchi uchun — yengil).
 * Almashtirilganlar 7 kun saqlanadi — o'g'irlikni aniqlash uchun.
 */
export async function pruneUserTokens(db: Db, userId: number) {
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  await db
    .delete(s.refreshTokens)
    .where(
      and(
        eq(s.refreshTokens.userId, userId),
        or(lt(s.refreshTokens.expiresAt, new Date()), lt(s.refreshTokens.revokedAt, weekAgo)),
      ),
    );
}

export async function touchLastSeen(db: Db, userId: number) {
  await db
    .update(s.users)
    .set({ lastSeenAt: sql`CURRENT_TIMESTAMP(3)` })
    .where(eq(s.users.id, userId));
}
