import {
  authTokenResponseSchema,
  staffDirectorySchema,
  staffListSchema,
  staffUserSchema,
} from '@barff/shared';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_STAFF } from '../../db/seed-data';

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const ADMIN = phone('admin');
const WEBP = readFileSync(
  resolve(import.meta.dirname, '../../../../../assets/products/granat/granat-350-front-200.webp'),
);
const MANAGER = phone('manager');

describe.skipIf(!url)('Xodimlar: admin qo‘shadi, parol beradi (MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  let adminToken = '';

  // Eski mijozlar `phone` maydonini yuboradi — u ham telefon yoki login qabul qiladi.
  const login = (p: string, password: string) =>
    app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: p, password } });

  const tokenOf = async (p: string, password = DEFAULT_SEED_PASSWORD) => {
    const res = await login(p, password);
    expect(res.statusCode, res.body).toBe(200);
    return authTokenResponseSchema.parse(res.json()).accessToken;
  };

  const as = (
    token: string,
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    payload?: Record<string, unknown>,
  ) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${token}` },
      ...(payload ? { payload } : {}),
    });

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-staff-')) }),
      database: createDatabase(url ?? ''),
    });
    await app.ready();
    adminToken = await tokenOf(ADMIN);
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  it('agent: admin bergan parol bilan darhol kiradi (almashtirish shart emas)', async () => {
    const res = await as(adminToken, 'POST', '/admin/users', {
      role: 'AGENT',
      fullName: 'MOCK Agent Sardor',
      phone: '90 555 11 22',
      password: 'Sardor2026',
    });
    expect(res.statusCode, res.body).toBe(201);
    const u = staffUserSchema.parse(res.json());
    expect(u).toMatchObject({ role: 'AGENT', phone: '+998905551122', isActive: true });
    expect(u.mustChangePassword).toBe(false);

    const ok = await login('+998905551122', 'Sardor2026');
    expect(ok.statusCode, ok.body).toBe(200);
    const auth = authTokenResponseSchema.parse(ok.json());
    expect(auth.user).toMatchObject({ role: 'AGENT', mustChangePassword: false });

    // Parol bazada ochiq saqlanmaydi, auditda yo'q
    const [row] = await database.db
      .select({ hash: s.users.passwordHash })
      .from(s.users)
      .where(eq(s.users.publicId, u.id));
    expect(row?.hash).not.toContain('Sardor2026');
    const logs = await database.db
      .select({ after: s.auditLogs.after })
      .from(s.auditLogs)
      .where(eq(s.auditLogs.entityId, u.id));
    expect(JSON.stringify(logs)).not.toContain('Sardor2026');

    // Takror telefon — 409
    const dup = await as(adminToken, 'POST', '/admin/users', {
      role: 'WAREHOUSE',
      fullName: 'MOCK Boshqa',
      phone: '+998905551122',
      password: 'Boshqa2026',
    });
    expect(dup.statusCode).toBe(409);
  });

  it('kuryer (mashina bilan) va omborchi; kiritish tekshiruvi; ro‘yxat filtri', async () => {
    const c = await as(adminToken, 'POST', '/admin/users', {
      role: 'COURIER',
      fullName: 'MOCK Kuryer Alisher',
      phone: '+998905551133',
      password: 'Alisher2026',
      vehicle: 'Damas 01A777AA',
      mustChangePassword: true,
    });
    expect(c.statusCode, c.body).toBe(201);
    expect(staffUserSchema.parse(c.json())).toMatchObject({
      vehicle: 'Damas 01A777AA',
      courierStatus: 'OFF',
      mustChangePassword: true,
    });
    const w = await as(adminToken, 'POST', '/admin/users', {
      role: 'WAREHOUSE',
      fullName: 'MOCK Omborchi Ali',
      phone: '+998905551144',
      password: 'Omborchi2026',
    });
    expect(w.statusCode, w.body).toBe(201);
    expect((await login('+998905551144', 'Omborchi2026')).statusCode).toBe(200);

    const bad = (body: Record<string, unknown>) => as(adminToken, 'POST', '/admin/users', body);
    const base = {
      role: 'AGENT',
      fullName: 'MOCK X',
      phone: '+998905551199',
      password: 'Parol2026',
    };
    expect((await bad({ ...base, password: 'qisqa' })).statusCode).toBe(400);
    expect((await bad({ ...base, phone: '123' })).statusCode).toBe(400);
    expect((await bad({ ...base, role: 'ADMIN' })).statusCode).toBe(400);
    expect((await bad({ ...base, vehicle: 'Damas' })).statusCode).toBe(400);

    const list = staffListSchema.parse(
      (await as(adminToken, 'GET', '/admin/users?role=COURIER')).json(),
    );
    expect(list.items.every((u) => u.role === 'COURIER')).toBe(true);
    expect(list.items.some((u) => u.fullName === 'MOCK Kuryer Alisher')).toBe(true);
    const found = staffListSchema.parse(
      (await as(adminToken, 'GET', '/admin/users?q=5551144')).json(),
    );
    expect(found.items.map((u) => u.fullName)).toEqual(['MOCK Omborchi Ali']);
    const all = staffListSchema.parse((await as(adminToken, 'GET', '/admin/users')).json());
    expect(all.items.some((u) => (u.role as string) === 'ADMIN')).toBe(false);
  });

  it('bloklash darhol ishlaydi; yangi parol — eskisi ishlamaydi', async () => {
    const created = staffUserSchema.parse(
      (
        await as(adminToken, 'POST', '/admin/users', {
          role: 'AGENT',
          fullName: 'MOCK Agent Bekzod',
          phone: '+998905551155',
          password: 'Bekzod2026',
        })
      ).json(),
    );
    const agentToken = await tokenOf('+998905551155', 'Bekzod2026');
    expect((await as(agentToken, 'GET', '/auth/me')).statusCode).toBe(200);

    const off = await as(adminToken, 'PATCH', `/admin/users/${created.id}`, { isActive: false });
    expect(off.statusCode, off.body).toBe(200);
    expect((await as(agentToken, 'GET', '/auth/me')).statusCode).toBe(401);
    expect((await login('+998905551155', 'Bekzod2026')).statusCode).toBe(403);

    await as(adminToken, 'PATCH', `/admin/users/${created.id}`, {
      isActive: true,
      fullName: 'MOCK Agent Bekzod 2',
    });
    const pw = await as(adminToken, 'POST', `/admin/users/${created.id}/password`, {
      password: 'YangiParol1',
    });
    expect(pw.statusCode, pw.body).toBe(200);
    expect(staffUserSchema.parse(pw.json()).fullName).toBe('MOCK Agent Bekzod 2');
    expect((await login('+998905551155', 'Bekzod2026')).statusCode).toBe(401);
    expect((await login('+998905551155', 'YangiParol1')).statusCode).toBe(200);

    // Telefonni band raqamga o'zgartirib bo'lmaydi
    const clash = await as(adminToken, 'PATCH', `/admin/users/${created.id}`, { phone: ADMIN });
    expect(clash.statusCode).toBe(409);
    // Admin hisobini bu yerdan o'zgartirib bo'lmaydi
    const [adm] = await database.db
      .select({ id: s.users.publicId })
      .from(s.users)
      .where(eq(s.users.phone, ADMIN));
    expect(
      (await as(adminToken, 'PATCH', `/admin/users/${adm?.id ?? ''}`, { isActive: false }))
        .statusCode,
    ).toBe(404);
  });

  it('faqat ADMIN: menejer — 403', async () => {
    const m = await tokenOf(MANAGER);
    expect((await as(m, 'GET', '/admin/users')).statusCode).toBe(403);
    expect(
      (
        await as(m, 'POST', '/admin/users', {
          role: 'AGENT',
          fullName: 'MOCK X',
          phone: '+998905551188',
          password: 'Parol2026',
        })
      ).statusCode,
    ).toBe(403);
  });

  it('telefonsiz xodim: admin login beradi → login + parol bilan kiradi', async () => {
    const res = await as(adminToken, 'POST', '/admin/users', {
      role: 'COURIER',
      fullName: 'MOCK Kuryer Telefonsiz',
      login: 'Kuryer7',
      password: 'Kuryer-777',
    });
    expect(res.statusCode, res.body).toBe(201);
    const u = staffUserSchema.parse(res.json());
    expect(u).toMatchObject({ phone: null, login: 'kuryer7', role: 'COURIER' });

    // Katta-kichik harf farqi yo'q; yangi `login` maydoni va eski `phone` maydoni ham ishlaydi
    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { login: 'KURYER7', password: 'Kuryer-777' },
    });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(authTokenResponseSchema.parse(ok.json()).user).toMatchObject({
      phone: null,
      login: 'kuryer7',
    });
    expect((await login('kuryer7', 'Kuryer-777')).statusCode).toBe(200);
    expect((await login('kuryer7', 'xato-parol')).statusCode).toBe(401);
    expect((await login('nomalum', 'Kuryer-777')).statusCode).toBe(401);

    // Yangi `login` maydonida telefon ham ishlaydi (istalgan ko'rinishda)
    const withPhone = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { login: ADMIN.replace('+998', ''), password: DEFAULT_SEED_PASSWORD },
    });
    expect(withPhone.statusCode, withPhone.body).toBe(200);

    // Login band → 409 (details.field = login)
    const dup = await as(adminToken, 'POST', '/admin/users', {
      role: 'AGENT',
      fullName: 'MOCK Boshqa',
      login: 'kuryer7',
      password: 'Boshqa-777',
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toMatchObject({ error: { details: { field: 'login' } } });

    // Na telefon, na login — 400; noto'g'ri login — 400
    for (const payload of [
      { role: 'AGENT', fullName: 'MOCK Hech', password: 'Hech-parol-1' },
      { role: 'AGENT', fullName: 'MOCK Hech', login: '1abc', password: 'Hech-parol-1' },
      { role: 'AGENT', fullName: 'MOCK Hech', login: 'ab', password: 'Hech-parol-1' },
    ]) {
      expect((await as(adminToken, 'POST', '/admin/users', payload)).statusCode).toBe(400);
    }

    // Loginni olib tashlab bo'lmaydi (telefon ham yo'q) → 400; telefon qo'shib, keyin login o'chirsa — 200
    expect(
      (await as(adminToken, 'PATCH', `/admin/users/${u.id}`, { login: null })).statusCode,
    ).toBe(400);
    const both = await as(adminToken, 'PATCH', `/admin/users/${u.id}`, {
      phone: '+998905557788',
      login: null,
    });
    expect(both.statusCode, both.body).toBe(200);
    expect(staffUserSchema.parse(both.json())).toMatchObject({
      phone: '+998905557788',
      login: null,
    });
    expect((await login('kuryer7', 'Kuryer-777')).statusCode).toBe(401);
    expect((await login('+998905557788', 'Kuryer-777')).statusCode).toBe(200);

    // Qidiruv login bo'yicha ham
    await as(adminToken, 'PATCH', `/admin/users/${u.id}`, { login: 'kuryer.sakkiz' });
    const list = staffListSchema.parse(
      (await as(adminToken, 'GET', '/admin/users?q=sakkiz')).json(),
    );
    expect(list.items.map((x) => x.id)).toEqual([u.id]);
  });

  it('o‘chirish: ro‘yxatdan yo‘qoladi, kira olmaydi, telefon bo‘shaydi; o‘zini — 400', async () => {
    const created = await as(adminToken, 'POST', '/admin/users', {
      role: 'AGENT',
      fullName: 'MOCK O‘chiriladigan',
      phone: '+998905559900',
      password: 'Ochir-2026',
    });
    expect(created.statusCode, created.body).toBe(201);
    const u = staffUserSchema.parse(created.json());
    const userToken = await tokenOf('+998905559900', 'Ochir-2026');

    const del = await as(adminToken, 'DELETE', `/admin/users/${u.id}`);
    expect(del.statusCode, del.body).toBe(204);
    const list = staffListSchema.parse((await as(adminToken, 'GET', '/admin/users')).json());
    expect(list.items.some((x) => x.id === u.id)).toBe(false);
    expect((await login('+998905559900', 'Ochir-2026')).statusCode).toBe(401);
    expect((await as(userToken, 'GET', '/auth/me')).statusCode).toBe(401);
    expect((await as(adminToken, 'DELETE', `/admin/users/${u.id}`)).statusCode).toBe(404);

    // Telefon yana ishlatiladi
    const again = await as(adminToken, 'POST', '/admin/users', {
      role: 'AGENT',
      fullName: 'MOCK Yangi egasi',
      phone: '+998905559900',
      password: 'Yangi-2026',
    });
    expect(again.statusCode, again.body).toBe(201);

    const [adm] = await database.db
      .select({ id: s.users.publicId })
      .from(s.users)
      .where(eq(s.users.phone, ADMIN));
    expect((await as(adminToken, 'DELETE', `/admin/users/${adm?.id ?? ''}`)).statusCode).toBe(404);
    const m = await tokenOf(MANAGER);
    expect((await as(m, 'DELETE', `/admin/users/${u.id}`)).statusCode).toBe(403);
  });

  it('rasm: yuklanadi, ro‘yxatda chiqadi, ochiq URL beriladi, olib tashlanadi', async () => {
    const created = await as(adminToken, 'POST', '/admin/users', {
      role: 'WAREHOUSE',
      fullName: 'MOCK Rasmli',
      phone: '+998905559911',
      password: 'Rasm-2026',
    });
    const u = staffUserSchema.parse(created.json());
    expect(u.avatarUrl).toBeNull();
    const up = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${u.id}/avatar`,
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'image/webp' },
      payload: WEBP,
    });
    expect(up.statusCode, up.body).toBe(200);
    const withPhoto = staffUserSchema.parse(up.json());
    expect(withPhoto.avatarUrl).toMatch(/^\/api\/v1\/files\/avatars\/[0-9A-Z]{26}\.webp$/);
    const img = await app.inject({ method: 'GET', url: withPhoto.avatarUrl ?? '' });
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/webp');

    const bad = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${u.id}/avatar`,
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'image/webp' },
      payload: Buffer.from('bu rasm emas'),
    });
    expect(bad.statusCode).toBe(400);

    const rm = await as(adminToken, 'DELETE', `/admin/users/${u.id}/avatar`);
    expect(rm.statusCode, rm.body).toBe(200);
    expect(staffUserSchema.parse(rm.json()).avatarUrl).toBeNull();
  });

  it('B53: hamkasblar ro‘yxati — barcha xodimlarga, rasm bilan; VENDOR va bloklanganlar yo‘q', async () => {
    const agentTok = await tokenOf(phone('agent1'));
    const res = await as(agentTok, 'GET', '/staff/directory');
    expect(res.statusCode, res.body).toBe(200);
    const dir = staffDirectorySchema.parse(res.json());
    const roles = new Set(dir.items.map((i) => i.role));
    expect(roles.has('VENDOR')).toBe(false);
    expect(roles.has('COURIER')).toBe(true);
    expect(roles.has('WAREHOUSE')).toBe(true);
    expect(dir.items.every((i) => i.role === 'COURIER' || i.vehicle === null)).toBe(true);
    const whTok = await tokenOf(phone('warehouse'));
    expect((await as(whTok, 'GET', '/staff/directory')).statusCode).toBe(200);
  });
});
