import {
  ErrorCode,
  RESET_KEY_FILE_NAME,
  RESET_KEY_HEADER,
  SETUP_CONTROLS_DEFAULTS,
  parseResetKeyFile,
  setupControlsSchema,
  type ResetKeyCreated,
  type ResetKeyError,
  type SetupControls,
  type VendorSetupControls,
} from '@barff/shared';
import { eq } from 'drizzle-orm';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { AppError } from '../../lib/errors';

/**
 * B97: SMY Control boshqaradigan tozalash menyulari va "Hammasini noldan boshlash" uchun USB
 * fleshka kaliti. Kalitning o'zi saqlanmaydi — faqat SHA-256 izi (`settings`); fayl SMY'da bir
 * marta yuklab olinadi va fleshkaga ko'chiriladi. Yangi kalit — eskisi bekor.
 */
export const SETUP_CONTROLS_KEY = 'vendor.setup_controls';
export const RESET_KEY_KEY = 'vendor.reset_key';

const storedKeySchema = z.object({ hash: z.string().length(64), createdAt: z.string() });

function sha256(v: string): string {
  return createHash('sha256').update(v).digest('hex');
}

async function readSetting(db: DbExecutor, key: string): Promise<unknown> {
  const [row] = await db
    .select({ value: s.settings.value })
    .from(s.settings)
    .where(eq(s.settings.key, key))
    .limit(1);
  return row?.value;
}

export async function setupControls(db: DbExecutor): Promise<SetupControls> {
  const p = setupControlsSchema.safeParse(await readSetting(db, SETUP_CONTROLS_KEY));
  return p.success ? p.data : SETUP_CONTROLS_DEFAULTS;
}

async function storedKey(db: DbExecutor) {
  const p = storedKeySchema.safeParse(await readSetting(db, RESET_KEY_KEY));
  return p.success ? p.data : null;
}

export async function vendorView(db: DbExecutor): Promise<VendorSetupControls> {
  const [controls, key] = await Promise.all([setupControls(db), storedKey(db)]);
  return { ...controls, keyCreatedAt: key?.createdAt ?? null };
}

export async function adminView(db: DbExecutor) {
  const [controls, key] = await Promise.all([setupControls(db), storedKey(db)]);
  return { ...controls, usbKey: key !== null };
}

export async function saveControls(
  db: DbExecutor,
  value: SetupControls,
  by: { userId: number; ip: string },
): Promise<VendorSetupControls> {
  const before = await setupControls(db);
  await db
    .insert(s.settings)
    .values({ key: SETUP_CONTROLS_KEY, value })
    .onDuplicateKeyUpdate({ set: { value } });
  await db.insert(s.auditLogs).values({
    userId: by.userId,
    action: 'vendor.setup_controls',
    entity: 'settings',
    entityId: SETUP_CONTROLS_KEY,
    before,
    after: value,
    ip: by.ip.slice(0, 45),
  });
  return vendorView(db);
}

/** Yangi USB kalit: fayl matni qaytariladi (faqat shu safar), bazada — izi. */
export async function createResetKey(
  db: DbExecutor,
  by: { userId: number; ip: string },
  now = new Date(),
): Promise<ResetKeyCreated> {
  const secret = randomBytes(32).toString('base64url');
  const createdAt = now.toISOString();
  const value = { hash: sha256(secret), createdAt };
  await db
    .insert(s.settings)
    .values({ key: RESET_KEY_KEY, value })
    .onDuplicateKeyUpdate({ set: { value } });
  await db.insert(s.auditLogs).values({
    userId: by.userId,
    action: 'vendor.reset_key',
    entity: 'settings',
    entityId: RESET_KEY_KEY,
    before: null,
    after: { createdAt },
    ip: by.ip.slice(0, 45),
  });
  const content = [
    RESET_KEY_HEADER,
    `created: ${createdAt}`,
    `key: ${secret}`,
    '',
    'Bu fayl BARFF Diler tizimida "Hammasini noldan boshlash" uchun kalit.',
    "Uni USB fleshkaga ko'chiring va hech kimga bermang. Yaratuvchi: SMY TECHNOLOGY.",
    '',
  ].join('\n');
  return { fileName: RESET_KEY_FILE_NAME, content, createdAt };
}

function keyError(reason: ResetKeyError): AppError {
  const msg: Record<ResetKeyError, string> = {
    NOT_SET: 'USB kalit hali yaratilmagan',
    MISSING: 'USB fleshkadagi kalit tanlanmagan',
    INVALID: 'USB fleshkadagi kalit noto‘g‘ri',
  };
  return new AppError(403, ErrorCode.FORBIDDEN, msg[reason], { usbKey: reason });
}

/** Menyu o'chiq bo'lsa yoki (noldan boshlashda) USB kalit mos kelmasa — 403. */
export async function assertAllowed(
  db: DbExecutor,
  kind: 'mockPurge' | 'fullReset',
  usbKey?: string,
): Promise<void> {
  const controls = await setupControls(db);
  if (!controls[kind]) {
    throw new AppError(403, ErrorCode.FORBIDDEN, 'Bu bo‘lim SMY Control’da o‘chirilgan', {
      disabled: kind,
    });
  }
  if (kind !== 'fullReset') return;
  const stored = await storedKey(db);
  if (!stored) throw keyError('NOT_SET');
  if (!usbKey) throw keyError('MISSING');
  const secret = parseResetKeyFile(usbKey);
  if (!secret) throw keyError('INVALID');
  const a = Buffer.from(sha256(secret), 'hex');
  const b = Buffer.from(stored.hash, 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw keyError('INVALID');
}
