import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, type Database } from './client';
import { createVendor, createVendorInputSchema, parseVendorArgs } from './create-vendor';
import { runMigrations } from './migrate';
import * as s from './schema';
import { seed } from './seed';

describe('vendor:create argumentlari', () => {
  it('--phone va --name (bo‘sh joy yoki = bilan)', () => {
    expect(parseVendorArgs(['--phone', '+998917111911'])).toEqual({ phone: '+998917111911' });
    expect(parseVendorArgs(['--phone=91 711 19 11', '--name', 'SMY Bakhrullo'])).toEqual({
      phone: '91 711 19 11',
      fullName: 'SMY Bakhrullo',
    });
    expect(parseVendorArgs(['--foo', 'x'])).toEqual({});
  });

  it('telefon majburiy, ism — standart "SMY TECHNOLOGY"', () => {
    expect(createVendorInputSchema.parse({ phone: '91 711 19 11' })).toEqual({
      phone: '+998917111911',
      fullName: 'SMY TECHNOLOGY',
    });
    expect(createVendorInputSchema.safeParse({}).success).toBe(false);
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('MySQL: vendor:create', () => {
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

  it('seed VENDOR yaratmaydi; CLI yaratadi, parol almashtirish majburiy, audit; ikkinchisi — rad', async () => {
    const { db } = database;
    expect(await db.select().from(s.users).where(eq(s.users.role, 'VENDOR'))).toHaveLength(0);

    const [admin] = await db.select().from(s.users).where(eq(s.users.role, 'ADMIN')).limit(1);
    expect(await createVendor(database, { phone: admin?.phone ?? '' })).toEqual({
      ok: false,
      reason: 'PHONE_TAKEN',
    });

    const result = await createVendor(database, { phone: '+998977777770' });
    if (!result.ok) throw new Error(result.reason);
    const [user] = await db.select().from(s.users).where(eq(s.users.phone, '+998977777770'));
    expect(user).toMatchObject({
      role: 'VENDOR',
      fullName: 'SMY TECHNOLOGY',
      mustChangePassword: true,
    });
    expect(await bcrypt.compare(result.password, user?.passwordHash ?? '')).toBe(true);
    const audit = await db
      .select()
      .from(s.auditLogs)
      .where(
        and(
          eq(s.auditLogs.action, 'user.bootstrap_vendor'),
          eq(s.auditLogs.entityId, user?.publicId ?? ''),
        ),
      );
    expect(audit).toHaveLength(1);

    expect(await createVendor(database, { phone: '+998977777771' })).toEqual({
      ok: false,
      reason: 'VENDOR_EXISTS',
    });
  });
});
