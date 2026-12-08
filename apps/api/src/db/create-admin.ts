/**
 * Birinchi ADMIN'ni yaratish (productionda seed taqiqlangan — docs/DEPLOY.md, 9-qadam).
 *   node server.js create-admin +998901234567 "Ism Familiya"
 * Vaqtinchalik parol bir marta ekranga chiqadi; birinchi kirishda almashtirish majburiy.
 * Tizimda faol ADMIN bo'lsa — rad etiladi (keyingi xodimlar Admin ilovasidan qo'shiladi).
 */
import { uzPhoneSchema } from '@barff/shared';
import { and, eq } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { ulid } from '../lib/ulid';
import { hashPassword } from '../modules/auth/service';
import type { Database } from './client';
import * as s from './schema';

/** Chalkashtiriladigan belgilarsiz (0/O, 1/l/I) — telefondan qo'lda terish oson. */
const PASSWORD_ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateTempPassword(length = 14): string {
  let out = '';
  for (let i = 0; i < length; i++)
    out += PASSWORD_ALPHABET.charAt(randomInt(PASSWORD_ALPHABET.length));
  return out;
}

export const createAdminInputSchema = z.object({
  phone: uzPhoneSchema,
  fullName: z.string().trim().min(2, 'ism kamida 2 belgi').max(120),
});

export type CreateAdminResult =
  | { ok: true; phone: string; password: string }
  | { ok: false; reason: 'ADMIN_EXISTS' | 'PHONE_TAKEN' };

export async function createAdmin(
  database: Database,
  input: { phone: string; fullName: string },
): Promise<CreateAdminResult> {
  const { phone, fullName } = createAdminInputSchema.parse(input);
  const { db } = database;

  const admins = await db
    .select({ id: s.users.id })
    .from(s.users)
    .where(and(eq(s.users.role, 'ADMIN'), eq(s.users.isActive, true)))
    .limit(1);
  if (admins.length > 0) return { ok: false, reason: 'ADMIN_EXISTS' };

  const taken = await db
    .select({ id: s.users.id })
    .from(s.users)
    .where(eq(s.users.phone, phone))
    .limit(1);
  if (taken.length > 0) return { ok: false, reason: 'PHONE_TAKEN' };

  const password = generateTempPassword();
  const passwordHash = await hashPassword(password);
  const publicId = ulid();

  await db.transaction(async (tx) => {
    const [res] = await tx.insert(s.users).values({
      publicId,
      phone,
      passwordHash,
      fullName,
      role: 'ADMIN',
      mustChangePassword: true,
    });
    await tx.insert(s.auditLogs).values({
      userId: res.insertId,
      action: 'user.bootstrap_admin',
      entity: 'user',
      entityId: publicId,
      after: { phone, fullName, role: 'ADMIN' },
    });
  });

  return { ok: true, phone, password };
}
