import {
  type StaffDirectory,
  isWeakAccessCode,
  roleNeedsAccessCode,
  STAFF_ROLES,
  type StaffList,
  type StaffUser,
  type staffCreateSchema,
  type staffPasswordSchema,
  type staffQuerySchema,
  type staffUpdateSchema,
} from '@barff/shared';
import { and, asc, desc, eq, inArray, isNull, like, ne, or, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db, DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import { randomInt } from 'node:crypto';
import type { TokenService } from '../../lib/tokens';
import { ulid } from '../../lib/ulid';
import type { AuthContext } from '../../plugins/auth';
import { hashPassword, revokeAllUserTokens } from '../auth/service';

/**
 * Xodimlar (Admin → Foydalanuvchilar): admin Agent / Omborchi / Kuryer / Menejerni o'zi qo'shadi
 * va parol beradi. Parol tiklansa yoki xodim bloklansa — ochiq sessiyalari yopiladi.
 */

type UserRow = typeof s.users.$inferSelect;
type StaffRoleValue = (typeof STAFF_ROLES)[number];

const isStaffRole = (r: string): r is StaffRoleValue =>
  (STAFF_ROLES as readonly string[]).includes(r);

function toStaff(u: UserRow): StaffUser {
  if (!isStaffRole(u.role)) throw AppError.notFound('Xodim topilmadi');
  return {
    id: u.publicId,
    role: u.role,
    fullName: u.fullName,
    phone: u.phone,
    login: u.login,
    avatarUrl: u.avatarUrl,
    vehicle: u.vehicle,
    courierStatus: u.courierStatus ?? null,
    isActive: u.isActive,
    mustChangePassword: u.mustChangePassword,
    accessCodeSetAt: u.accessCodeSetAt?.toISOString() ?? null,
    lastSeenAt: u.lastSeenAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

const phoneTaken = () =>
  AppError.conflict('Bu telefon raqami bilan xodim allaqachon bor', { field: 'phone' });
const loginTaken = () => AppError.conflict('Bu login band', { field: 'login' });

async function audit(
  tx: DbExecutor,
  auth: AuthContext,
  ip: string,
  action: string,
  entityId: string,
  before: unknown,
  after: unknown,
) {
  await tx.insert(s.auditLogs).values({
    userId: auth.userId,
    action,
    entity: 'user',
    entityId,
    before: before ?? null,
    after: after ?? null,
    ip: ip.slice(0, 45),
  });
}

async function findStaff(db: DbExecutor, publicId: string): Promise<UserRow> {
  const [u] = await db
    .select()
    .from(s.users)
    .where(
      and(
        eq(s.users.publicId, publicId),
        inArray(s.users.role, [...STAFF_ROLES]),
        isNull(s.users.deletedAt),
      ),
    )
    .limit(1);
  if (!u) throw AppError.notFound('Xodim topilmadi');
  return u;
}

async function assertPhoneFree(db: DbExecutor, phone: string, exceptId?: number) {
  const [u] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.phone, phone));
  if (u && u.id !== exceptId) throw phoneTaken();
}

async function assertLoginFree(db: DbExecutor, login: string, exceptId?: number) {
  const [u] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.login, login));
  if (u && u.id !== exceptId) throw loginTaken();
}

function escapeLike(v: string): string {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * B53: hamkasblar ro'yxati — barcha xodim ilovalarida (rasm, ism, rol). Faqat faollar;
 * VENDOR (SMY) ko'rsatilmaydi. Tartib: rol, keyin ism.
 */
export async function staffDirectory(db: Db): Promise<StaffDirectory> {
  const rows = await db
    .select({
      id: s.users.publicId,
      name: s.users.fullName,
      role: s.users.role,
      avatarUrl: s.users.avatarUrl,
      phone: s.users.phone,
      vehicle: s.users.vehicle,
    })
    .from(s.users)
    .where(and(eq(s.users.isActive, true), ne(s.users.role, 'VENDOR')))
    .orderBy(asc(s.users.role), asc(s.users.fullName));
  return {
    items: rows.map((r) => ({ ...r, vehicle: r.role === 'COURIER' ? r.vehicle : null })),
  };
}

export async function listStaff(db: Db, q: z.output<typeof staffQuerySchema>): Promise<StaffList> {
  const conds: (SQL | undefined)[] = [
    inArray(s.users.role, q.role ? [q.role] : [...STAFF_ROLES]),
    isNull(s.users.deletedAt),
  ];
  if (q.q) {
    const p = `%${escapeLike(q.q)}%`;
    const digits = q.q.replace(/\D/g, '');
    conds.push(
      or(
        like(s.users.fullName, p),
        like(s.users.login, `%${escapeLike(q.q.toLowerCase())}%`),
        digits.length >= 3 ? like(s.users.phone, `%${digits}%`) : undefined,
      ),
    );
  }
  const rows = await db
    .select()
    .from(s.users)
    .where(and(...conds))
    .orderBy(desc(s.users.isActive), asc(s.users.role), asc(s.users.fullName))
    .limit(500);
  return { items: rows.map(toStaff) };
}

export async function createStaff(
  db: Db,
  auth: AuthContext,
  ip: string,
  input: z.output<typeof staffCreateSchema>,
): Promise<StaffUser> {
  const passwordHash = await hashPassword(input.password);
  const publicId = ulid();
  const courier = input.role === 'COURIER';
  await db.transaction(async (tx) => {
    if (input.phone) await assertPhoneFree(tx, input.phone);
    if (input.login) await assertLoginFree(tx, input.login);
    await tx.insert(s.users).values({
      publicId,
      phone: input.phone ?? null,
      login: input.login ?? null,
      passwordHash,
      fullName: input.fullName,
      role: input.role,
      mustChangePassword: input.mustChangePassword,
      vehicle: courier && input.vehicle ? input.vehicle : null,
      // Yangi kuryer "Dam" da: ishni "Ishdaman" (rozilik bilan) boshlaydi (SAVOLLAR #97).
      courierStatus: courier ? 'OFF' : null,
    });
    // Parol auditga yozilmaydi.
    await audit(tx, auth, ip, 'user.create', publicId, null, {
      role: input.role,
      fullName: input.fullName,
      phone: input.phone ?? null,
      login: input.login ?? null,
    });
  });
  return toStaff(await findStaff(db, publicId));
}

export async function updateStaff(
  db: Db,
  auth: AuthContext,
  ip: string,
  publicId: string,
  input: z.output<typeof staffUpdateSchema>,
): Promise<StaffUser> {
  const before = await findStaff(db, publicId);
  if (input.vehicle && before.role !== 'COURIER') {
    throw AppError.badRequest('Mashina faqat kuryer uchun');
  }
  const nextPhone = input.phone === undefined ? before.phone : input.phone;
  const nextLogin = input.login === undefined ? before.login : input.login;
  if (!nextPhone && !nextLogin) {
    throw AppError.badRequest('Telefon yoki login qolishi kerak — aks holda xodim kira olmaydi');
  }
  const credsChanged = nextPhone !== before.phone || nextLogin !== before.login;
  await db.transaction(async (tx) => {
    if (nextPhone && nextPhone !== before.phone) await assertPhoneFree(tx, nextPhone, before.id);
    if (nextLogin && nextLogin !== before.login) await assertLoginFree(tx, nextLogin, before.id);
    const set: Partial<typeof s.users.$inferInsert> = {};
    if (input.fullName !== undefined) set.fullName = input.fullName;
    if (input.phone !== undefined) set.phone = input.phone;
    if (input.login !== undefined) set.login = input.login;
    if (input.vehicle !== undefined) set.vehicle = input.vehicle === '' ? null : input.vehicle;
    if (input.isActive !== undefined) set.isActive = input.isActive;
    await tx.update(s.users).set(set).where(eq(s.users.id, before.id));
    await audit(
      tx,
      auth,
      ip,
      input.isActive === false && before.isActive ? 'user.deactivate' : 'user.update',
      publicId,
      {
        fullName: before.fullName,
        phone: before.phone,
        login: before.login,
        vehicle: before.vehicle,
        isActive: before.isActive,
      },
      input,
    );
  });
  // Bloklandi yoki telefon/login o'zgardi — barcha qurilmalardan chiqariladi.
  if (input.isActive === false || credsChanged) {
    await revokeAllUserTokens(db, before.id);
  }
  return toStaff(await findStaff(db, publicId));
}

export async function setStaffPassword(
  db: Db,
  auth: AuthContext,
  ip: string,
  publicId: string,
  input: z.output<typeof staffPasswordSchema>,
): Promise<StaffUser> {
  const user = await findStaff(db, publicId);
  const passwordHash = await hashPassword(input.password);
  await db.transaction(async (tx) => {
    await tx
      .update(s.users)
      .set({ passwordHash, mustChangePassword: input.mustChangePassword })
      .where(eq(s.users.id, user.id));
    await audit(tx, auth, ip, 'user.password_reset', publicId, null, {
      mustChangePassword: input.mustChangePassword,
    });
  });
  await revokeAllUserTokens(db, user.id);
  return toStaff(await findStaff(db, publicId));
}

/**
 * Xodimni o'chirish: ro'yxatdan yo'qoladi, kira olmaydi (sessiyalar yopiladi), telefon va login
 * bo'shaydi (qayta ishlatish mumkin). Buyurtma va tarixdagi ismi saqlanadi (yumshoq o'chirish).
 * Kuryerda qo'lida buyurtma bo'lsa — 409.
 */
export async function deleteStaff(
  db: Db,
  auth: AuthContext,
  ip: string,
  publicId: string,
  now = new Date(),
): Promise<void> {
  const user = await findStaff(db, publicId);
  if (user.id === auth.userId) throw AppError.badRequest('O‘zingizni o‘chira olmaysiz');
  if (user.role === 'COURIER') {
    const [active] = await db
      .select({ id: s.orders.id })
      .from(s.orders)
      .where(
        and(
          eq(s.orders.courierId, user.id),
          inArray(s.orders.status, ['ASSIGNED', 'ACCEPTED', 'ON_THE_WAY']),
        ),
      )
      .limit(1);
    if (active) {
      throw AppError.conflict('Kuryerda faol buyurtma bor — avval boshqa kuryerga bering');
    }
  }
  await db.transaction(async (tx) => {
    await tx
      .update(s.users)
      .set({
        deletedAt: now,
        isActive: false,
        phone: null,
        login: null,
        courierStatus: user.role === 'COURIER' ? 'OFF' : user.courierStatus,
      })
      .where(eq(s.users.id, user.id));
    await audit(
      tx,
      auth,
      ip,
      'user.delete',
      publicId,
      { fullName: user.fullName, phone: user.phone, login: user.login, role: user.role },
      null,
    );
  });
  await revokeAllUserTokens(db, user.id);
}

/** Rasm: `avatarUrl` (null — olib tashlash). */
export async function setStaffAvatar(
  db: Db,
  auth: AuthContext,
  ip: string,
  publicId: string,
  avatarUrl: string | null,
): Promise<StaffUser> {
  const user = await findStaff(db, publicId);
  await db.transaction(async (tx) => {
    await tx.update(s.users).set({ avatarUrl }).where(eq(s.users.id, user.id));
    await audit(
      tx,
      auth,
      ip,
      'user.avatar',
      publicId,
      { avatarUrl: user.avatarUrl },
      { avatarUrl },
    );
  });
  return toStaff(await findStaff(db, publicId));
}

function isDup(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } };
  return err.code === 'ER_DUP_ENTRY' || err.cause?.code === 'ER_DUP_ENTRY';
}

/**
 * B25 (R19): hodimga 5 xonali maxfiy kod. Admin o'zi yozadi yoki server tasodifiy yaratadi.
 * Kod faqat shu javobda ko'rinadi; bazada HMAC xeshi. Yangi kod eskisini bekor qiladi
 * (allaqachon tasdiqlangan qurilmalar ishlayveradi — ularni "Qurilmalar"da bekor qilish mumkin).
 */
export async function setAccessCode(
  db: Db,
  tokens: TokenService,
  auth: AuthContext,
  ip: string,
  publicId: string,
  wanted: string | undefined,
): Promise<{ code: string; setAt: string }> {
  const user = await findStaff(db, publicId);
  if (!roleNeedsAccessCode(user.role)) {
    throw AppError.badRequest('Maxfiy kod faqat Agent, Omborchi va Kuryer uchun');
  }
  const setAt = new Date();
  for (let attempt = 0; attempt < 30; attempt++) {
    let code = wanted ?? String(randomInt(0, 100_000)).padStart(5, '0');
    if (!wanted && isWeakAccessCode(code)) continue;
    code = code.trim();
    try {
      await db.transaction(async (tx) => {
        await tx
          .update(s.users)
          .set({ accessCodeHash: tokens.hashAccessCode(code), accessCodeSetAt: setAt })
          .where(eq(s.users.id, user.id));
        // Kod auditga yozilmaydi — faqat fakt.
        await audit(tx, auth, ip, 'user.access_code', publicId, null, {
          setAt: setAt.toISOString(),
        });
      });
      return { code, setAt: setAt.toISOString() };
    } catch (e) {
      if (!isDup(e)) throw e;
      if (wanted) {
        throw AppError.conflict('Bu kod boshqa hodimda bor — boshqasini tanlang', {
          field: 'code',
        });
      }
    }
  }
  throw AppError.serviceUnavailable();
}
