import {
  authTokenResponseSchema,
  authUserSchema,
  deviceStatusSchema,
  staffAccessCodeResponseSchema,
  staffDeviceListSchema,
  staffListSchema,
} from '@barff/shared';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_STAFF } from '../../db/seed-data';

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const WEBP = readFileSync(
  resolve(import.meta.dirname, '../../../../../assets/products/granat/granat-350-front-200.webp'),
);

/** B25: hodim ilovasiga kirish — maxfiy kod, qurilma bloki, murojaat, admin profili. */
describe.skipIf(!url)('B25: maxfiy kod va qurilma (MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  let adminToken = '';
  const ids = new Map<string, string>();

  const post = (path: string, payload: Record<string, unknown>, token?: string) =>
    app.inject({
      method: 'POST',
      url: `/api/v1${path}`,
      payload,
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
  const get = (path: string, token: string) =>
    app.inject({
      method: 'GET',
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${token}` },
    });
  const login = (p: string, deviceToken?: string) =>
    post('/auth/login', {
      login: p,
      password: DEFAULT_SEED_PASSWORD,
      ...(deviceToken ? { deviceToken } : {}),
    });
  const newDevice = async (deviceApp: 'diler' | 'ombor' | 'kuryer') => {
    const res = await post('/auth/device/start', { app: deviceApp });
    expect(res.statusCode, res.body).toBe(200);
    return res.json<{ deviceToken: string }>().deviceToken;
  };
  const setCode = async (key: string, code?: string) => {
    const res = await post(
      `/admin/users/${ids.get(key) ?? ''}/access-code`,
      code ? { code } : {},
      adminToken,
    );
    return res;
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    app = await buildApp({
      env: loadEnv({
        NODE_ENV: 'test',
        ACCESS_CODE_REQUIRED: 'true',
        RATE_LIMIT_MAX: '1000000',
        UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-device-')),
      }),
      database: createDatabase(url ?? ''),
      logger: false,
    });
    await app.ready();
    const res = await login(phone('admin'));
    expect(res.statusCode, res.body).toBe(200);
    adminToken = authTokenResponseSchema.parse(res.json()).accessToken;
    const list = staffListSchema.parse((await get('/admin/users', adminToken)).json());
    for (const u of SEED_STAFF) {
      const found = list.items.find((i) => i.phone === u.phone);
      if (found) ids.set(u.key, found.id);
    }
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  it('admin va boshqa admin-ilova rollari qurilmasiz kiradi', async () => {
    expect((await login(phone('admin'))).statusCode).toBe(200);
    expect((await login(phone('manager'))).statusCode).toBe(200);
  });

  it('agent login/parol to‘g‘ri bo‘lsa ham qurilmasiz kira olmaydi', async () => {
    const res = await login(phone('agent1'));
    expect(res.statusCode).toBe(403);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('DEVICE_NOT_VERIFIED');
    // Tasdiqlanmagan qurilma tokeni ham yetmaydi.
    const t = await newDevice('diler');
    expect((await login(phone('agent1'), t)).statusCode).toBe(403);
  });

  it('admin kod beradi: tasodifiy yoki o‘zi yozgan; oson va band kod — rad', async () => {
    const r1 = await setCode('agent1');
    expect(r1.statusCode, r1.body).toBe(200);
    expect(staffAccessCodeResponseSchema.parse(r1.json()).code).toMatch(/^\d{5}$/);
    expect((await setCode('agent1', '11111')).statusCode).toBe(400);
    expect((await setCode('agent1', '12345')).statusCode).toBe(400);
    expect((await setCode('agent1', '40719')).statusCode).toBe(200);
    // Boshqa hodimga xuddi shu kod — 409.
    expect((await setCode('agent2', '40719')).statusCode).toBe(409);
    expect((await setCode('agent2', '58203')).statusCode).toBe(200);
    expect((await setCode('courier1', '61842')).statusCode).toBe(200);
    // Admin/menejerga kod berilmaydi (staff ro'yxatida menejer bor).
    expect((await setCode('manager', '73591')).statusCode).toBe(400);
    const list = staffListSchema.parse((await get('/admin/users', adminToken)).json());
    expect(list.items.find((u) => u.id === ids.get('agent1'))?.accessCodeSetAt).toBeTruthy();
  });

  it('to‘g‘ri kod → qurilma shu hodimga bog‘lanadi → login ishlaydi', async () => {
    const t = await newDevice('diler');
    const st = deviceStatusSchema.parse(
      (await post('/auth/device/status', { deviceToken: t })).json(),
    );
    expect(st).toMatchObject({ required: true, status: 'PENDING', attemptsLeft: 3 });
    const ok = await post('/auth/device/unlock', { deviceToken: t, code: '40719' });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(deviceStatusSchema.parse(ok.json()).status).toBe('ACTIVE');
    const res = await login(phone('agent1'), t);
    expect(res.statusCode, res.body).toBe(200);
    // Boshqa agent shu qurilmadan (o'z paroli bilan) kira olmaydi.
    expect((await login(phone('agent2'), t)).statusCode).toBe(403);
  });

  it('boshqa ilova hodimining kodi — xato (kuryer kodi agent ilovasida)', async () => {
    const t = await newDevice('diler');
    const res = await post('/auth/device/unlock', { deviceToken: t, code: '61842' });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('ACCESS_CODE_INVALID');
    const k = await newDevice('kuryer');
    expect((await post('/auth/device/unlock', { deviceToken: k, code: '61842' })).statusCode).toBe(
      200,
    );
    expect((await login(phone('courier1'), k)).statusCode).toBe(200);
  });

  it('3 xato → blok; murojaat → admin ko‘radi → ochadi → kod oynasi qaytadan', async () => {
    const t = await newDevice('diler');
    const wrong = () => post('/auth/device/unlock', { deviceToken: t, code: '99001' });
    const r1 = await wrong();
    expect(r1.statusCode).toBe(400);
    expect(
      r1.json<{ error: { details: { attemptsLeft: number } } }>().error.details.attemptsLeft,
    ).toBe(2);
    expect((await wrong()).statusCode).toBe(400);
    const r3 = await wrong();
    expect(r3.statusCode).toBe(423);
    expect(r3.json<{ error: { code: string } }>().error.code).toBe('DEVICE_BLOCKED');
    // Bloklangan qurilmada to'g'ri kod ham o'tmaydi.
    expect((await post('/auth/device/unlock', { deviceToken: t, code: '58203' })).statusCode).toBe(
      423,
    );

    const ap = await post('/auth/device/appeal', {
      deviceToken: t,
      fullName: 'Bobur',
      phone: '90 000 00 12',
      note: 'Kodni adashtirdim',
    });
    expect(ap.statusCode, ap.body).toBe(200);
    expect(deviceStatusSchema.parse(ap.json())).toMatchObject({
      status: 'BLOCKED',
      appealSent: true,
      attemptsLeft: 0,
    });

    const list = staffDeviceListSchema.parse(
      (await get('/admin/devices?filter=blocked', adminToken)).json(),
    );
    expect(list.blockedCount).toBe(1);
    const dev = list.items[0];
    expect(dev?.appeal).toMatchObject({ fullName: 'Bobur', phone: '+998900000012' });
    // Murojaatdagi telefon bo'yicha hodim taniladi.
    expect(dev?.user?.id).toBe(ids.get('agent2'));

    // Adminga bildirishnoma ketgan.
    const notes = await get('/notifications', adminToken);
    expect(notes.body).toContain('Hodim qurilmasi bloklandi');

    const un = await post(`/admin/devices/${dev?.id ?? ''}/unblock`, {}, adminToken);
    expect(un.statusCode, un.body).toBe(200);
    const st = deviceStatusSchema.parse(
      (await post('/auth/device/status', { deviceToken: t })).json(),
    );
    expect(st).toMatchObject({ status: 'PENDING', attemptsLeft: 3, appealSent: false });
    expect((await post('/auth/device/unlock', { deviceToken: t, code: '58203' })).statusCode).toBe(
      200,
    );
    expect((await login(phone('agent2'), t)).statusCode).toBe(200);
  });

  it('admin qurilmani bekor qiladi — sessiya va login yopiladi', async () => {
    const t = await newDevice('ombor');
    expect((await setCode('warehouse', '30517')).statusCode).toBe(200);
    expect((await post('/auth/device/unlock', { deviceToken: t, code: '30517' })).statusCode).toBe(
      200,
    );
    const res = await login(phone('warehouse'), t);
    expect(res.statusCode).toBe(200);
    const cookie = res.cookies.find((c) => c.name === 'brf_rt');
    expect(cookie).toBeTruthy();

    const list = staffDeviceListSchema.parse(
      (
        await get(`/admin/devices?filter=active&userId=${ids.get('warehouse') ?? ''}`, adminToken)
      ).json(),
    );
    expect(list.items).toHaveLength(1);
    const rv = await post(`/admin/devices/${list.items[0]?.id ?? ''}/revoke`, {}, adminToken);
    expect(rv.statusCode, rv.body).toBe(200);

    const refresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { brf_rt: cookie?.value ?? '' },
    });
    expect(refresh.statusCode).toBe(401);
    expect((await login(phone('warehouse'), t)).statusCode).toBe(403);
  });

  it('noto‘g‘ri token — 401; ruxsatsiz rol admin yo‘llariga kira olmaydi', async () => {
    const res = await post('/auth/device/unlock', { deviceToken: 'x'.repeat(43), code: '40719' });
    expect(res.statusCode).toBe(401);
    const mgr = authTokenResponseSchema.parse((await login(phone('manager'))).json()).accessToken;
    expect((await get('/admin/devices', mgr)).statusCode).toBe(403);
  });

  it('IP bo‘yicha: ko‘p xato kod (yangi qurilmalar bilan) — 429', async () => {
    const throttled = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', ACCESS_CODE_REQUIRED: 'true', RATE_LIMIT_MAX: '1000000' }),
      database: createDatabase(url ?? ''),
      logger: false,
    });
    await throttled.ready();
    const codes: number[] = [];
    // 4 ta qurilma × 3 urinish: har biri bloklanadi, 11-urinishdan IP ham to'xtaydi.
    for (let d = 0; d < 4; d++) {
      const start = await throttled.inject({
        method: 'POST',
        url: '/api/v1/auth/device/start',
        payload: { app: 'diler' },
        remoteAddress: '10.9.8.7',
      });
      const deviceToken = start.json<{ deviceToken: string }>().deviceToken;
      for (let i = 0; i < 3; i++) {
        const r = await throttled.inject({
          method: 'POST',
          url: '/api/v1/auth/device/unlock',
          payload: { deviceToken, code: '99002' },
          remoteAddress: '10.9.8.7',
        });
        codes.push(r.statusCode);
      }
    }
    expect(codes.slice(0, 3)).toEqual([400, 400, 423]);
    expect(codes.at(-1)).toBe(429);
    await throttled.close();
  });

  it('R16: admin o‘z ismi, telefoni, rasmini o‘zgartiradi; agent — faqat tilni', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { fullName: 'MOCK Bosh Admin', phone: '90 000 00 91' },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(authUserSchema.parse(res.json())).toMatchObject({
      fullName: 'MOCK Bosh Admin',
      phone: '+998900000091',
    });
    // Band telefon — 409.
    const taken = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { phone: phone('manager') },
    });
    expect(taken.statusCode).toBe(409);

    const up = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/me/avatar',
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'image/webp' },
      payload: WEBP,
    });
    expect(up.statusCode, up.body).toBe(200);
    const me = authUserSchema.parse(up.json());
    expect(me.avatarUrl).toMatch(/^\/api\/v1\/files\/avatars\//);

    // Xodim rasmi (admin yuklaydi) o'z ilovasidagi /auth/me da ham ko'rinadi (R15).
    const t = await newDevice('kuryer');
    expect((await post('/auth/device/unlock', { deviceToken: t, code: '61842' })).statusCode).toBe(
      200,
    );
    const av = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${ids.get('courier1') ?? ''}/avatar`,
      headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'image/webp' },
      payload: WEBP,
    });
    expect(av.statusCode, av.body).toBe(200);
    const cToken = authTokenResponseSchema.parse((await login(phone('courier1'), t)).json());
    expect(cToken.user.avatarUrl).toMatch(/^\/api\/v1\/files\/avatars\//);

    const deny = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${cToken.accessToken}` },
      payload: { fullName: 'Boshqa ism' },
    });
    expect(deny.statusCode).toBe(403);
    const ownPhoto = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/me/avatar',
      headers: { authorization: `Bearer ${cToken.accessToken}`, 'content-type': 'image/webp' },
      payload: WEBP,
    });
    expect(ownPhoto.statusCode).toBe(403);
  });
});
