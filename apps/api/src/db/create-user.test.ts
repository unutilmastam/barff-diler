import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, type Database } from './client';
import { createUser, createUserInputSchema, parseUserArgs } from './create-user';
import { runMigrations } from './migrate';
import * as s from './schema';
import { seed } from './seed';

describe('create-user argumentlari', () => {
  it('--role, --phone, --name, --vehicle (bo‘sh joy yoki = bilan)', () => {
    expect(
      parseUserArgs(['--role', 'agent', '--phone=91 711 19 11', '--name', 'Ali Valiyev', '--x']),
    ).toEqual({ role: 'agent', phone: '91 711 19 11', fullName: 'Ali Valiyev' });
    expect(parseUserArgs(['--vehicle=Damas 01A123BC'])).toEqual({ vehicle: 'Damas 01A123BC' });
    expect(parseUserArgs(['--name=A=B'])).toEqual({ fullName: 'A=B' });
  });

  it('rol katta-kichik harfsiz; ruxsat — AGENT, WAREHOUSE, COURIER, MANAGER', () => {
    expect(
      createUserInputSchema.parse({ role: 'courier', phone: '917111911', fullName: ' Ali ' }),
    ).toEqual({ role: 'COURIER', phone: '+998917111911', fullName: 'Ali' });
    for (const role of ['ADMIN', 'VENDOR', 'OWNER', 'ACCOUNTANT', '']) {
      expect(
        createUserInputSchema.safeParse({ role, phone: '+998917111911', fullName: 'Ali' }).success,
      ).toBe(false);
    }
  });

  it('telefon va ism majburiy; --vehicle faqat kuryerga', () => {
    expect(createUserInputSchema.safeParse({ role: 'AGENT', fullName: 'Ali' }).success).toBe(false);
    expect(
      createUserInputSchema.safeParse({ role: 'AGENT', phone: '+998917111911', fullName: 'A' })
        .success,
    ).toBe(false);
    expect(
      createUserInputSchema.safeParse({
        role: 'AGENT',
        phone: '+998917111911',
        fullName: 'Ali',
        vehicle: 'Damas',
      }).success,
    ).toBe(false);
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('MySQL: create-user', () => {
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

  it('har bir rol: vaqtinchalik parol, almashtirish majburiy, audit', async () => {
    const { db } = database;
    const roles = ['AGENT', 'WAREHOUSE', 'COURIER', 'MANAGER'] as const;
    for (const [i, role] of roles.entries()) {
      const phone = `+99897777778${String(i)}`;
      const result = await createUser(database, {
        role,
        phone,
        fullName: `MOCK ${role}`,
        ...(role === 'COURIER' ? { vehicle: 'Damas 01A123BC' } : {}),
      });
      if (!result.ok) throw new Error(result.reason);
      expect(result.role).toBe(role);
      expect(result.password).toMatch(/^[A-Za-z2-9]{14}$/);
      const [user] = await db.select().from(s.users).where(eq(s.users.phone, phone));
      expect(user).toMatchObject({
        role,
        fullName: `MOCK ${role}`,
        mustChangePassword: true,
        isActive: true,
        courierStatus: role === 'COURIER' ? 'FREE' : null,
        vehicle: role === 'COURIER' ? 'Damas 01A123BC' : null,
      });
      expect(await bcrypt.compare(result.password, user?.passwordHash ?? '')).toBe(true);
      const audit = await db
        .select()
        .from(s.auditLogs)
        .where(
          and(
            eq(s.auditLogs.action, 'user.cli_create'),
            eq(s.auditLogs.entityId, user?.publicId ?? ''),
          ),
        );
      expect(audit).toHaveLength(1);
    }
  });

  it('band telefon — rad etiladi, hech narsa yozilmaydi', async () => {
    const { db } = database;
    const [admin] = await db.select().from(s.users).where(eq(s.users.role, 'ADMIN')).limit(1);
    const before = await db.select({ id: s.users.id }).from(s.users);
    expect(
      await createUser(database, { role: 'AGENT', phone: admin?.phone ?? '', fullName: 'Ali' }),
    ).toEqual({ ok: false, reason: 'PHONE_TAKEN' });
    expect(await db.select({ id: s.users.id }).from(s.users)).toHaveLength(before.length);
  });
});
