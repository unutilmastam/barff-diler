import {
  ACCESS_CODE_APP_ROLE,
  ACCESS_CODE_MAX_ATTEMPTS,
  ErrorCode,
  canUseApp,
  type AccessCodeApp,
  type DeviceStatusInfo,
  type Role,
  type StaffDevice,
  type StaffDeviceList,
  type staffDeviceQuerySchema,
} from '@barff/shared';
import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db, DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';
import type { TokenService } from '../../lib/tokens';
import { ulid } from '../../lib/ulid';
import { notifyRoles } from '../notify/hub';

/**
 * B25 — hodim qurilmasi va maxfiy kod (docs/16 §6, R17–R19).
 *
 * Qurilma tokeni faqat brauzerda (localStorage); bazada HMAC xeshi. Kod bo'yicha hodim topiladi
 * (`users.access_code_hash` unique). Xato urinishlar QURILMA bo'yicha sanaladi: kod oynasida
 * hodim hali noma'lum (login'dan oldin) — 3 xato → qurilma BLOCKED, faqat admin ochadi.
 * Yangi token olib qayta urinishga qarshi — IP bo'yicha qo'shimcha chegara (routes).
 */

type DeviceRow = typeof s.staffDevices.$inferSelect;

export async function findDevice(
  db: DbExecutor,
  tokens: TokenService,
  token: string,
): Promise<DeviceRow | null> {
  const [row] = await db
    .select()
    .from(s.staffDevices)
    .where(eq(s.staffDevices.tokenHash, tokens.hashDeviceToken(token)))
    .limit(1);
  return row ?? null;
}

export async function startDevice(
  db: Db,
  tokens: TokenService,
  app: AccessCodeApp,
  client: { userAgent: string | undefined; ip: string },
): Promise<string> {
  // Eski, hech qachon tasdiqlanmagan qurilmalar (30 kun) — tozalanadi.
  await db
    .delete(s.staffDevices)
    .where(
      and(
        eq(s.staffDevices.status, 'PENDING'),
        isNull(s.staffDevices.userId),
        lt(s.staffDevices.createdAt, new Date(Date.now() - 30 * 24 * 3600 * 1000)),
      ),
    );
  const { token, hash } = tokens.newDeviceToken();
  await db.insert(s.staffDevices).values({
    publicId: ulid(),
    tokenHash: hash,
    app,
    userAgent: client.userAgent?.slice(0, 255) ?? null,
    ip: client.ip.slice(0, 45),
  });
  return token;
}

export function statusOf(row: DeviceRow | null, required: boolean): DeviceStatusInfo {
  if (!row) {
    return {
      required,
      status: 'PENDING',
      attemptsLeft: ACCESS_CODE_MAX_ATTEMPTS,
      appealSent: false,
    };
  }
  return {
    required,
    status: row.status,
    attemptsLeft: Math.max(0, ACCESS_CODE_MAX_ATTEMPTS - row.failedAttempts),
    appealSent: row.appealAt !== null,
  };
}

export type UnlockResult =
  { ok: true; device: DeviceRow } | { ok: false; blocked: boolean; attemptsLeft: number };

/**
 * Kodni tekshiradi. To'g'ri bo'lsa — qurilma ACTIVE va hodimga bog'lanadi. Xato — hisoblagich,
 * 3-xatoda BLOCKED + adminga bildirishnoma.
 */
export async function unlockDevice(
  db: Db,
  tokens: TokenService,
  device: DeviceRow,
  code: string,
): Promise<UnlockResult> {
  if (device.status === 'BLOCKED') {
    throw new AppError(
      423,
      ErrorCode.DEVICE_BLOCKED,
      'Qurilma bloklangan. Adminga murojaat qiling.',
    );
  }
  if (device.status === 'REVOKED') {
    throw new AppError(403, ErrorCode.DEVICE_NOT_VERIFIED, 'Qurilma bekor qilingan');
  }
  const role = ACCESS_CODE_APP_ROLE[device.app];
  const [user] = await db
    .select({ id: s.users.id, role: s.users.role, isActive: s.users.isActive })
    .from(s.users)
    .where(and(eq(s.users.accessCodeHash, tokens.hashAccessCode(code)), isNull(s.users.deletedAt)))
    .limit(1);

  // Boshqa ilova hodimining kodi ham "xato" — kod qaysi ilovaga tegishli ekani oshkor bo'lmaydi.
  if (user?.role === role && user.isActive) {
    await db
      .update(s.staffDevices)
      .set({
        status: 'ACTIVE',
        userId: user.id,
        failedAttempts: 0,
        unlockedAt: new Date(),
        lastUsedAt: new Date(),
      })
      .where(eq(s.staffDevices.id, device.id));
    return {
      ok: true,
      device: { ...device, status: 'ACTIVE', userId: user.id, failedAttempts: 0 },
    };
  }

  const fails = device.failedAttempts + 1;
  const blocked = fails >= ACCESS_CODE_MAX_ATTEMPTS;
  await db
    .update(s.staffDevices)
    .set({
      failedAttempts: fails,
      ...(blocked ? { status: 'BLOCKED' as const, blockedAt: new Date() } : {}),
    })
    .where(eq(s.staffDevices.id, device.id));
  if (blocked) {
    await notifyRoles(
      db,
      ['ADMIN'],
      'DEVICE_BLOCKED',
      (l) =>
        l === 'ru'
          ? {
              title: 'Устройство сотрудника заблокировано',
              body: 'Секретный код введён неверно 3 раза. Откройте: Сотрудники → Обращения.',
            }
          : l === 'uz-Cyrl'
            ? {
                title: 'Ходим қурилмаси блокланди',
                body: 'Махфий код 3 марта нотўғри киритилди. Ходимлар → Мурожаатлар.',
              }
            : {
                title: 'Hodim qurilmasi bloklandi',
                body: "Maxfiy kod 3 marta noto'g'ri kiritildi. Xodimlar → Murojaatlar.",
              },
      false,
    );
  }
  return { ok: false, blocked, attemptsLeft: Math.max(0, ACCESS_CODE_MAX_ATTEMPTS - fails) };
}

export async function appealDevice(
  db: Db,
  device: DeviceRow,
  input: { fullName: string; phone?: string | undefined; note?: string | undefined },
): Promise<void> {
  if (device.status !== 'BLOCKED') {
    throw AppError.conflict('Qurilma bloklanmagan');
  }
  const first = device.appealAt === null;
  await db
    .update(s.staffDevices)
    .set({
      appealName: input.fullName,
      appealPhone: input.phone ?? null,
      appealNote: input.note ?? null,
      appealAt: new Date(),
    })
    .where(eq(s.staffDevices.id, device.id));
  if (first) {
    await notifyRoles(
      db,
      ['ADMIN'],
      'DEVICE_APPEAL',
      (l) =>
        l === 'ru'
          ? { title: `Обращение: ${input.fullName}`, body: 'Просит разблокировать устройство.' }
          : l === 'uz-Cyrl'
            ? { title: `Мурожаат: ${input.fullName}`, body: 'Қурилмани блокдан чиқаришни сўрайди.' }
            : {
                title: `Murojaat: ${input.fullName}`,
                body: 'Qurilmani blokdan ochishni so‘raydi.',
              },
      false,
    );
  }
}

/**
 * Login paytida: kod talab qilinadigan rol uchun qurilma shu hodimga bog'langan va faol bo'lishi
 * shart. Qaytaradi: qurilma id (refresh token'ga yoziladi) yoki null (talab yo'q).
 */
export async function assertDeviceForLogin(
  db: Db,
  tokens: TokenService,
  user: { id: number; role: Role },
  deviceToken: string | undefined,
): Promise<number> {
  const deny = () =>
    new AppError(
      403,
      ErrorCode.DEVICE_NOT_VERIFIED,
      'Bu qurilma maxfiy kod bilan tasdiqlanmagan. Avval admin bergan kodni kiriting.',
    );
  if (!deviceToken) throw deny();
  const device = await findDevice(db, tokens, deviceToken);
  if (device?.status !== 'ACTIVE' || device.userId !== user.id) throw deny();
  if (!canUseApp(device.app, user.role)) throw deny();
  await db
    .update(s.staffDevices)
    .set({ lastUsedAt: new Date() })
    .where(eq(s.staffDevices.id, device.id));
  return device.id;
}

/* ------------------------------------------------------------------ admin */

export async function listDevices(
  db: Db,
  q: z.output<typeof staffDeviceQuerySchema>,
): Promise<StaffDeviceList> {
  let userFilter: number | undefined;
  if (q.userId) {
    const [u] = await db
      .select({ id: s.users.id })
      .from(s.users)
      .where(eq(s.users.publicId, q.userId))
      .limit(1);
    if (!u) return { items: [], blockedCount: await blockedCount(db) };
    userFilter = u.id;
  }
  const rows = await db
    .select({
      d: s.staffDevices,
      user: {
        publicId: s.users.publicId,
        fullName: s.users.fullName,
        role: s.users.role,
        avatarUrl: s.users.avatarUrl,
      },
    })
    .from(s.staffDevices)
    .leftJoin(s.users, eq(s.users.id, s.staffDevices.userId))
    .where(
      and(
        q.filter === 'blocked'
          ? eq(s.staffDevices.status, 'BLOCKED')
          : eq(s.staffDevices.status, 'ACTIVE'),
        userFilter !== undefined ? eq(s.staffDevices.userId, userFilter) : undefined,
      ),
    )
    .orderBy(desc(s.staffDevices.appealAt), desc(s.staffDevices.updatedAt))
    .limit(200);

  // Murojaatdagi telefon xodimnikiga mos kelsa — kim ekanini ko'rsatamiz (admin tekshiradi).
  const phones = [
    ...new Set(rows.map((r) => r.d.appealPhone).filter((p): p is string => Boolean(p))),
  ];
  const byPhone = new Map<
    string,
    { publicId: string; fullName: string; role: string; avatarUrl: string | null }
  >();
  if (phones.length > 0) {
    const us = await db
      .select({
        phone: s.users.phone,
        publicId: s.users.publicId,
        fullName: s.users.fullName,
        role: s.users.role,
        avatarUrl: s.users.avatarUrl,
      })
      .from(s.users)
      .where(and(inArray(s.users.phone, phones), isNull(s.users.deletedAt)));
    for (const u of us) if (u.phone) byPhone.set(u.phone, u);
  }

  const items: StaffDevice[] = rows.map(({ d, user }) => {
    const who = user ?? (d.appealPhone ? (byPhone.get(d.appealPhone) ?? null) : null);
    const staffRole =
      who && (who.role === 'AGENT' || who.role === 'WAREHOUSE' || who.role === 'COURIER')
        ? who.role
        : null;
    return {
      id: d.publicId,
      app: d.app,
      status: d.status,
      failedAttempts: d.failedAttempts,
      user:
        who && staffRole
          ? {
              id: who.publicId,
              fullName: who.fullName,
              role: staffRole,
              avatarUrl: who.avatarUrl,
            }
          : null,
      userAgent: d.userAgent,
      ip: d.ip,
      appeal:
        d.appealName && d.appealAt
          ? {
              fullName: d.appealName,
              phone: d.appealPhone,
              note: d.appealNote,
              at: d.appealAt.toISOString(),
            }
          : null,
      blockedAt: d.blockedAt?.toISOString() ?? null,
      unlockedAt: d.unlockedAt?.toISOString() ?? null,
      lastUsedAt: d.lastUsedAt?.toISOString() ?? null,
      createdAt: d.createdAt.toISOString(),
    };
  });
  return { items, blockedCount: await blockedCount(db) };
}

async function blockedCount(db: Db): Promise<number> {
  const [row] = await db
    .select({ n: sql<string>`count(*)` })
    .from(s.staffDevices)
    .where(eq(s.staffDevices.status, 'BLOCKED'));
  return Number(row?.n ?? 0);
}

async function findByPublicId(db: DbExecutor, publicId: string): Promise<DeviceRow> {
  const [row] = await db
    .select()
    .from(s.staffDevices)
    .where(eq(s.staffDevices.publicId, publicId))
    .limit(1);
  if (!row) throw AppError.notFound('Qurilma topilmadi');
  return row;
}

/** Blokdan ochish: hisoblagich 0, holat PENDING — hodim yana kod oynasini ko'radi (R18). */
export async function unblockDevice(db: Db, publicId: string): Promise<DeviceRow> {
  const row = await findByPublicId(db, publicId);
  if (row.status !== 'BLOCKED') throw AppError.conflict('Qurilma bloklanmagan');
  await db
    .update(s.staffDevices)
    .set({
      status: 'PENDING',
      failedAttempts: 0,
      blockedAt: null,
      appealName: null,
      appealPhone: null,
      appealNote: null,
      appealAt: null,
    })
    .where(eq(s.staffDevices.id, row.id));
  return row;
}

/** Bog'langan qurilmani bekor qilish: shu qurilmadagi sessiyalar ham yopiladi (cascade). */
export async function revokeDevice(db: Db, publicId: string): Promise<DeviceRow> {
  const row = await findByPublicId(db, publicId);
  await db.transaction(async (tx) => {
    await tx.delete(s.refreshTokens).where(eq(s.refreshTokens.deviceId, row.id));
    await tx
      .update(s.staffDevices)
      .set({ status: 'REVOKED', userId: null })
      .where(eq(s.staffDevices.id, row.id));
  });
  return row;
}
