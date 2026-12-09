/**
 * Xodim yaratish (serverdan, Admin ilovasidagi "Foydalanuvchilar" bo'limi tayyor bo'lguncha):
 *   node server.js create-user --role AGENT|WAREHOUSE|COURIER|MANAGER --phone +998… --name "…"
 *     [--vehicle "Damas 01A123BC"]   (faqat COURIER)
 * Vaqtinchalik parol bir marta ekranga chiqadi; birinchi kirishda almashtirish majburiy.
 * ADMIN — `create-admin`, VENDOR — `vendor:create` (alohida qoidalar bilan).
 */
import { uzPhoneSchema } from '@barff/shared';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { ulid } from '../lib/ulid';
import { hashPassword } from '../modules/auth/service';
import type { Database } from './client';
import { generateTempPassword } from './create-admin';
import * as s from './schema';

export const CLI_USER_ROLES = ['AGENT', 'WAREHOUSE', 'COURIER', 'MANAGER'] as const;
export type CliUserRole = (typeof CLI_USER_ROLES)[number];

export const createUserInputSchema = z
  .object({
    role: z.preprocess(
      (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
      z.enum(CLI_USER_ROLES, { error: `rol: ${CLI_USER_ROLES.join(' | ')}` }),
    ),
    phone: uzPhoneSchema,
    fullName: z.string().trim().min(2, 'ism kamida 2 belgi').max(120),
    vehicle: z.string().trim().min(1).max(60).optional(),
  })
  .refine((v) => v.vehicle === undefined || v.role === 'COURIER', {
    path: ['vehicle'],
    error: '--vehicle faqat COURIER uchun',
  });
export type CreateUserInput = z.input<typeof createUserInputSchema>;

const FLAGS = {
  '--role': 'role',
  '--phone': 'phone',
  '--name': 'fullName',
  '--vehicle': 'vehicle',
} as const;
type FlagKey = keyof typeof FLAGS;
const isFlag = (f: string): f is FlagKey => f in FLAGS;

/** `--role X --phone Y --name "Z"` (yoki `--role=X`) argumentlarini o'qiydi; noma'lumlari e'tiborsiz. */
export function parseUserArgs(
  args: readonly string[],
): Partial<Record<(typeof FLAGS)[FlagKey], string>> {
  const out: Partial<Record<(typeof FLAGS)[FlagKey], string>> = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    const eqAt = arg.indexOf('=');
    const flag = eqAt >= 0 ? arg.slice(0, eqAt) : arg;
    if (!isFlag(flag)) continue;
    let value: string | undefined;
    if (eqAt >= 0) value = arg.slice(eqAt + 1);
    else {
      value = args[i + 1];
      i++;
    }
    if (value !== undefined) out[FLAGS[flag]] = value;
  }
  return out;
}

export type CreateUserResult =
  | { ok: true; phone: string; role: CliUserRole; password: string }
  | { ok: false; reason: 'PHONE_TAKEN' };

export async function createUser(
  database: Database,
  input: CreateUserInput,
): Promise<CreateUserResult> {
  const { role, phone, fullName, vehicle } = createUserInputSchema.parse(input);
  const { db } = database;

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
      role,
      mustChangePassword: true,
      vehicle: role === 'COURIER' ? (vehicle ?? null) : null,
      courierStatus: role === 'COURIER' ? 'FREE' : null,
    });
    await tx.insert(s.auditLogs).values({
      userId: res.insertId,
      action: 'user.cli_create',
      entity: 'user',
      entityId: publicId,
      after: { phone, fullName, role },
    });
  });

  return { ok: true, phone, role, password };
}
