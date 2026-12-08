import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, type Database } from './client';
import { createAdmin, createAdminInputSchema, generateTempPassword } from './create-admin';
import { runMigrations } from './migrate';
import * as s from './schema';
import { seed } from './seed';

describe('generateTempPassword', () => {
  it('14 belgi, chalkash belgilarsiz, har safar boshqa', () => {
    const a = generateTempPassword();
    expect(a).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{14}$/);
    expect(generateTempPassword()).not.toBe(a);
  });
});

describe('createAdminInputSchema', () => {
  it('telefonni E.164 ga keltiradi, ismni tekshiradi', () => {
    expect(createAdminInputSchema.parse({ phone: '90 123 45 67', fullName: ' Ali ' })).toEqual({
      phone: '+998901234567',
      fullName: 'Ali',
    });
    expect(createAdminInputSchema.safeParse({ phone: '123', fullName: 'Ali' }).success).toBe(false);
    expect(
      createAdminInputSchema.safeParse({ phone: '+998901234567', fullName: 'A' }).success,
    ).toBe(false);
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('MySQL: create-admin', () => {
  let database: Database;
  const log = () => undefined;

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, log);
    await seed(database, { reset: true, log });
  });

  afterAll(async () => {
    await seed(database, { reset: true, log });
    await database.close();
  });

  it('faol ADMIN bo‘lsa — rad etiladi', async () => {
    const result = await createAdmin(database, { phone: '+998977777777', fullName: 'Yangi' });
    expect(result).toEqual({ ok: false, reason: 'ADMIN_EXISTS' });
  });

  it('ADMIN yo‘q bo‘lsa — yaratadi, parol almashtirish majburiy, audit yoziladi', async () => {
    const { db } = database;
    await db.update(s.users).set({ isActive: false }).where(eq(s.users.role, 'ADMIN'));

    // Band telefon
    const [staff] = await db.select().from(s.users).where(eq(s.users.role, 'MANAGER')).limit(1);
    expect(await createAdmin(database, { phone: staff?.phone ?? '', fullName: 'X Y' })).toEqual({
      ok: false,
      reason: 'PHONE_TAKEN',
    });

    const result = await createAdmin(database, { phone: '97 777 77 77', fullName: 'Bosh Admin' });
    if (!result.ok) throw new Error(result.reason);
    expect(result.phone).toBe('+998977777777');

    const [user] = await db.select().from(s.users).where(eq(s.users.phone, '+998977777777'));
    expect(user).toMatchObject({ role: 'ADMIN', isActive: true, mustChangePassword: true });
    expect(await bcrypt.compare(result.password, user?.passwordHash ?? '')).toBe(true);

    const audit = await db
      .select()
      .from(s.auditLogs)
      .where(
        and(
          eq(s.auditLogs.action, 'user.bootstrap_admin'),
          eq(s.auditLogs.entityId, user?.publicId ?? ''),
        ),
      );
    expect(audit).toHaveLength(1);

    // Endi ADMIN bor — ikkinchi marta rad
    expect(await createAdmin(database, { phone: '+998977777778', fullName: 'Ikkinchi' })).toEqual({
      ok: false,
      reason: 'ADMIN_EXISTS',
    });
  });
});
