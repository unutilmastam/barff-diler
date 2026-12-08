/**
 * VENDOR (SMY / ITcoDe) foydalanuvchisini yaratish — faqat serverda, interfeysdan emas (docs/09 §1):
 *   node server.js vendor:create --phone +998901234567 [--name "Ism Familiya"]
 * Vaqtinchalik parol bir marta ekranga chiqadi; birinchi kirishda almashtirish majburiy.
 * Bitta faol VENDOR: bor bo'lsa — rad etiladi.
 */
import { uzPhoneSchema } from '@barff/shared';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { ulid } from '../lib/ulid';
import { hashPassword } from '../modules/auth/service';
import type { Database } from './client';
import { generateTempPassword } from './create-admin';
import * as s from './schema';

export const DEFAULT_VENDOR_NAME = 'SMY TECHNOLOGY';

export const createVendorInputSchema = z.object({
  phone: uzPhoneSchema,
  fullName: z.string().trim().min(2, 'ism kamida 2 belgi').max(120).default(DEFAULT_VENDOR_NAME),
});

/** `--phone +998… --name "…"` (yoki `--phone=…`) argumentlarini o'qiydi. */
export function parseVendorArgs(args: readonly string[]): { phone?: string; fullName?: string } {
  const out: { phone?: string; fullName?: string } = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    const [flag, inline] = arg.split('=', 2);
    const value = inline ?? args[i + 1];
    if (flag !== '--phone' && flag !== '--name') continue;
    if (inline === undefined) i++;
    if (value === undefined) continue;
    if (flag === '--phone') out.phone = value;
    else out.fullName = value;
  }
  return out;
}

export type CreateVendorResult =
  | { ok: true; phone: string; password: string }
  | { ok: false; reason: 'VENDOR_EXISTS' | 'PHONE_TAKEN' };

export async function createVendor(
  database: Database,
  input: { phone: string; fullName?: string },
): Promise<CreateVendorResult> {
  const { phone, fullName } = createVendorInputSchema.parse(input);
  const { db } = database;

  const vendors = await db
    .select({ id: s.users.id })
    .from(s.users)
    .where(and(eq(s.users.role, 'VENDOR'), eq(s.users.isActive, true)))
    .limit(1);
  if (vendors.length > 0) return { ok: false, reason: 'VENDOR_EXISTS' };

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
      role: 'VENDOR',
      mustChangePassword: true,
    });
    await tx.insert(s.auditLogs).values({
      userId: res.insertId,
      action: 'user.bootstrap_vendor',
      entity: 'user',
      entityId: publicId,
      after: { phone, fullName, role: 'VENDOR' },
    });
  });

  return { ok: true, phone, password };
}
