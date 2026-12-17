import {
  ErrorCode,
  REFRESH_COOKIE,
  apiErrorSchema,
  authTokenResponseSchema,
  authUserSchema,
} from '@barff/shared';
import { eq, isNull } from 'drizzle-orm';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_STAFF } from '../../db/seed-data';
import { orderScope, scopedOrders } from '../../lib/scope';
import { Throttle } from '../../lib/throttle';
import { requireRole } from '../../plugins/auth';

const url = process.env.TEST_DATABASE_URL;

const phoneOf = (role: string) => {
  const u = SEED_STAFF.find((x) => x.role === role);
  if (!u) throw new Error(role);
  return u.phone;
};
const AGENT_PHONE = SEED_STAFF.find((u) => u.role === 'AGENT')?.phone ?? '';

function refreshCookie(res: LightMyRequestResponse) {
  return res.cookies.find((c) => c.name === REFRESH_COOKIE);
}

describe.skipIf(!url)('Auth API (MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  let throttle: Throttle;

  const login = (phone: string, password = DEFAULT_SEED_PASSWORD, ip = '10.0.0.1') =>
    app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone, password },
      remoteAddress: ip,
    });

  const loginOk = async (phone: string) => {
    const res = await login(phone);
    expect(res.statusCode, res.body).toBe(200);
    const body = authTokenResponseSchema.parse(res.json());
    const cookie = refreshCookie(res);
    if (!cookie) throw new Error('cookie yo‘q');
    return { ...body, cookie: cookie.value };
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
  });

  beforeEach(async () => {
    throttle = new Throttle();
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test' }),
      database: createDatabase(url ?? ''),
      loginThrottle: throttle,
    });
    app.get('/__test/admin-only', { preHandler: requireRole('ADMIN', 'MANAGER') }, (req) => ({
      role: req.auth?.role,
    }));
    app.get(
      '/__test/scope',
      { preHandler: requireRole('AGENT', 'COURIER', 'WAREHOUSE', 'ADMIN') },
      async (req) => {
        const auth = req.auth;
        if (!auth) throw new Error('auth');
        const rows = await database.db
          .select({ id: s.orders.id })
          .from(s.orders)
          .where(scopedOrders(auth));
        return {
          scoped: orderScope(auth) !== undefined,
          role: auth.role,
          count: rows.length,
        };
      },
    );
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await database.close();
  });

  it("login: to'g'ri parol → access + httpOnly cookie", async () => {
    const res = await login('+998 90 000 00 01');
    expect(res.statusCode).toBe(200);
    const body = authTokenResponseSchema.parse(res.json());
    expect(body.user.role).toBe('ADMIN');
    expect(body.expiresIn).toBe(900);
    expect(body.user).not.toHaveProperty('passwordHash');
    const c = refreshCookie(res);
    expect(c).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/api' });
    expect(c?.maxAge).toBe(30 * 24 * 3600);
    expect(res.headers['cache-control']).toBe('no-store');
    await app.close();
  });

  it("login: noto'g'ri parol va noma'lum telefon — bir xil 401", async () => {
    const a = await login(phoneOf('ADMIN'), 'noto‘g‘ri-parol');
    const b = await login('+998 99 999 99 99', 'noto‘g‘ri-parol');
    expect(a.statusCode).toBe(401);
    expect(b.statusCode).toBe(401);
    expect(apiErrorSchema.parse(a.json()).error.code).toBe(ErrorCode.INVALID_CREDENTIALS);
    expect(apiErrorSchema.parse(a.json()).error.message).toBe(
      apiErrorSchema.parse(b.json()).error.message,
    );
    await app.close();
  });

  it("B60: boshqa ilova hisobi — noto'g'ri parol bilan bir xil 401, cookie berilmaydi", async () => {
    const send = (app_: string) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { phone: phoneOf('ADMIN'), password: DEFAULT_SEED_PASSWORD, app: app_ },
        remoteAddress: '10.0.0.7',
      });
    const wrong = await send('kuryer');
    expect(wrong.statusCode).toBe(401);
    expect(refreshCookie(wrong)).toBeUndefined();
    const bad = await login(phoneOf('ADMIN'), 'noto‘g‘ri-parol', '10.0.0.8');
    const w = apiErrorSchema.parse(wrong.json()).error;
    const b = apiErrorSchema.parse(bad.json()).error;
    expect([w.code, w.message]).toEqual([b.code, b.message]);
    const ok = await send('admin');
    expect(ok.statusCode, ok.body).toBe(200);
    await app.close();
  });

  it('login: 5 xato urinish → 429, to‘g‘ri parol ham bloklanadi; boshqa IP — ishlaydi', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await login(phoneOf('MANAGER'), 'xato-parol-123')).statusCode).toBe(401);
    }
    const blocked = await login(phoneOf('MANAGER'));
    expect(blocked.statusCode).toBe(429);
    expect(apiErrorSchema.parse(blocked.json()).error.code).toBe(ErrorCode.RATE_LIMITED);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(800);
    expect((await login(phoneOf('MANAGER'), DEFAULT_SEED_PASSWORD, '10.0.0.2')).statusCode).toBe(
      200,
    );
    await app.close();
  });

  it('B66: soxta X-Forwarded-For bilan cheklovni aylanib bo‘lmaydi; ko‘p IP — hisob yopiladi', async () => {
    // Proksi orqali (unix socket/loopback): boshidagi soxta qiymat e'tiborsiz, oxirgisi — haqiqiy.
    const viaProxy = (spoof: string, password = 'xato-parol-123') =>
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { phone: phoneOf('OWNER'), password },
        remoteAddress: '127.0.0.1',
        headers: { 'x-forwarded-for': `${spoof}, 203.0.113.50` },
      });
    for (let i = 0; i < 5; i++)
      expect((await viaProxy(`198.51.100.${String(i)}`)).statusCode).toBe(401);
    expect((await viaProxy('198.51.100.99')).statusCode).toBe(429);

    // Taqsimlangan hujum: har urinish boshqa (haqiqiy) IP dan — 10 xatodan keyin hisob yopiladi.
    const fromIp = (ip: string, password = 'xato-parol-123') =>
      login(phoneOf('ACCOUNTANT'), password, ip);
    for (let i = 0; i < 10; i++) expect((await fromIp(`10.9.0.${String(i)}`)).statusCode).toBe(401);
    const locked = await fromIp('10.9.1.1', DEFAULT_SEED_PASSWORD);
    expect(locked.statusCode).toBe(429);
    await app.close();

    // Hisoblagich bazada: server qayta ishga tushsa (yangi jarayon) ham blok saqlanadi.
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test' }),
      database: createDatabase(url ?? ''),
      loginThrottle: new Throttle(),
    });
    expect((await fromIp('10.9.2.2', DEFAULT_SEED_PASSWORD)).statusCode).toBe(429);
    await database.db.delete(s.authThrottle);
    expect((await fromIp('10.9.2.3', DEFAULT_SEED_PASSWORD)).statusCode).toBe(200);
    await app.close();
  });

  it('login: validatsiya — 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone: '123' },
    });
    expect(res.statusCode).toBe(400);
    await app.close();
  });

  it('me: Bearer bilan; tokensiz/buzilgan — 401', async () => {
    const { accessToken } = await loginOk(AGENT_PHONE);
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ role: 'AGENT', fullName: 'MOCK Agent Jasur' });
    expect(me.json()).not.toHaveProperty('dealer');

    expect((await app.inject({ method: 'GET', url: '/api/v1/auth/me' })).statusCode).toBe(401);
    const bad = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${accessToken}x` },
    });
    expect(bad.statusCode).toBe(401);
    await app.close();
  });

  const refreshWith = (cookie: string) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { [REFRESH_COOKIE]: cookie },
    });
  const nextCookie = (res: LightMyRequestResponse) => {
    expect(res.statusCode, res.body).toBe(200);
    const c = refreshCookie(res)?.value;
    if (!c) throw new Error('cookie yo‘q');
    return c;
  };

  it('refresh: rotation — yangi cookie; javob yetib bormasa eski token bilan davom etadi (B62)', async () => {
    const first = await loginOk(phoneOf('WAREHOUSE'));
    const r1 = await refreshWith(first.cookie);
    const c1 = nextCookie(r1);
    expect(c1).not.toBe(first.cookie);
    expect(authTokenResponseSchema.parse(r1.json()).user.role).toBe('WAREHOUSE');

    // c1 qurilmaga yetib bormadi (internet uzildi) — eski token yana keladi: chiqarib yuborilmaydi.
    const c2 = nextCookie(await refreshWith(first.cookie));
    expect(c2).not.toBe(c1);
    // Yetib bormagan c1 endi ishlamaydi, zanjir c2 bilan davom etadi.
    const c3 = nextCookie(await refreshWith(c2));
    expect(c3).not.toBe(c2);
    await app.close();
  });

  it('B62: o‘g‘irlik gumoni faqat shu qurilmani yopadi — boshqa qurilmadagi sessiya qoladi', async () => {
    const phone = await loginOk(phoneOf('ADMIN'));
    const pc = await loginOk(phoneOf('ADMIN'));
    const a1 = nextCookie(await refreshWith(phone.cookie));
    const a2 = nextCookie(await refreshWith(a1));
    const a3 = nextCookie(await refreshWith(a2));
    // a1 dan keyingi token (a2) allaqachon ishlatilgan — a1 ni boshqa birov yuboryapti.
    expect((await refreshWith(a1)).statusCode).toBe(401);
    expect((await refreshWith(a3)).statusCode).toBe(401);
    // Kompyuter sessiyasi joyida, ko‘p marta yangilanadi.
    let c = pc.cookie;
    for (let i = 0; i < 3; i += 1) c = nextCookie(await refreshWith(c));
    await app.close();
  });

  it('B62: bir qurilmada kirish boshqa qurilmani chiqarmaydi', async () => {
    const phone = await loginOk(phoneOf('ADMIN'));
    await loginOk(phoneOf('ADMIN'));
    await loginOk(phoneOf('ADMIN'));
    nextCookie(await refreshWith(phone.cookie));
    await app.close();
  });

  it('refresh: cookiesiz yoki noma’lum — 401', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/v1/auth/refresh' })).statusCode).toBe(
      401,
    );
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { [REFRESH_COOKIE]: 'yolgon-token' },
    });
    expect(res.statusCode).toBe(401);
    await app.close();
  });

  it('logout: refresh bekor qilinadi, cookie tozalanadi', async () => {
    const { cookie } = await loginOk(phoneOf('COURIER'));
    const out = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      cookies: { [REFRESH_COOKIE]: cookie },
    });
    expect(out.statusCode).toBe(200);
    expect(refreshCookie(out)?.value).toBe('');
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { [REFRESH_COOKIE]: cookie },
    });
    expect(r.statusCode).toBe(401);
    await app.close();
  });

  it('requireRole: ADMIN/MANAGER ruxsat, AGENT — 403', async () => {
    const admin = await loginOk(phoneOf('ADMIN'));
    const dealer = await loginOk(AGENT_PHONE);
    const ok = await app.inject({
      method: 'GET',
      url: '/__test/admin-only',
      headers: { authorization: `Bearer ${admin.accessToken}` },
    });
    expect(ok.json()).toEqual({ role: 'ADMIN' });
    const no = await app.inject({
      method: 'GET',
      url: '/__test/admin-only',
      headers: { authorization: `Bearer ${dealer.accessToken}` },
    });
    expect(no.statusCode).toBe(403);
    expect(apiErrorSchema.parse(no.json()).error.code).toBe(ErrorCode.FORBIDDEN);
    await app.close();
  });

  it("ma'lumot filtri: diler (AGENT) — o'z buyurtmalari, admin cheklovsiz", async () => {
    const dealer = await loginOk(AGENT_PHONE);
    const admin = await loginOk(phoneOf('ADMIN'));
    const d = await app.inject({
      method: 'GET',
      url: '/__test/scope',
      headers: { authorization: `Bearer ${dealer.accessToken}` },
    });
    expect(d.json()).toMatchObject({ scoped: true, role: 'AGENT', count: 0 });
    const a = await app.inject({
      method: 'GET',
      url: '/__test/scope',
      headers: { authorization: `Bearer ${admin.accessToken}` },
    });
    expect(a.json()).toMatchObject({ scoped: false, role: 'ADMIN' });
    await app.close();
  });

  it('B73: prefs — akkauntga saqlanadi, qisman birlashtiriladi, yangi loginda qaytadi', async () => {
    const agent = SEED_STAFF.find((u) => u.role === 'AGENT')?.phone ?? '';
    const { accessToken } = await loginOk(agent);
    const headers = { authorization: `Bearer ${accessToken}` };
    const on = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers,
      payload: { prefs: { ledgerMode: true } },
    });
    expect(on.statusCode, on.body).toBe(200);
    expect(authUserSchema.parse(on.json()).prefs).toEqual({ ledgerMode: true });
    // Boshqa qurilma: yangi login — o'sha sozlama.
    const again = await loginOk(agent);
    expect(again.user.prefs.ledgerMode).toBe(true);
    // Til o'zgarsa prefs saqlanib qoladi.
    await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers,
      payload: { locale: 'ru' },
    });
    const me = authUserSchema.parse(
      (await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers })).json(),
    );
    expect(me.prefs.ledgerMode).toBe(true);
    await database.db
      .update(s.users)
      .set({ prefs: null, locale: 'uz' })
      .where(eq(s.users.phone, agent));
    await app.close();
  });

  it('bloklangan foydalanuvchi: mavjud access ham ishlamaydi, login 403', async () => {
    const courier2 = SEED_STAFF.filter((u) => u.role === 'COURIER')[1]?.phone ?? '';
    const { accessToken, cookie } = await loginOk(courier2);
    await database.db.update(s.users).set({ isActive: false }).where(eq(s.users.phone, courier2));
    try {
      const me = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization: `Bearer ${accessToken}` },
      });
      expect(me.statusCode).toBe(401);
      const r = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        cookies: { [REFRESH_COOKIE]: cookie },
      });
      expect(r.statusCode).toBe(401);
      const l = await login(courier2);
      expect(l.statusCode).toBe(403);
      expect(apiErrorSchema.parse(l.json()).error.code).toBe(ErrorCode.ACCOUNT_DISABLED);
    } finally {
      await database.db.update(s.users).set({ isActive: true }).where(eq(s.users.phone, courier2));
      await app.close();
    }
  });

  it('majburiy parol almashtirish: boshqa amallar 403, almashtirgach ochiladi; boshqa sessiyalar yopiladi', async () => {
    const phone = phoneOf('MANAGER');
    await database.db
      .update(s.users)
      .set({ mustChangePassword: true })
      .where(eq(s.users.phone, phone));
    const other = await loginOk(phone); // boshqa qurilma
    const cur = await loginOk(phone);
    expect(cur.user.mustChangePassword).toBe(true);
    const auth = { authorization: `Bearer ${cur.accessToken}` };

    const blocked = await app.inject({ method: 'GET', url: '/__test/admin-only', headers: auth });
    expect(blocked.statusCode).toBe(403);
    expect(apiErrorSchema.parse(blocked.json()).error.code).toBe(
      ErrorCode.PASSWORD_CHANGE_REQUIRED,
    );
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: auth })).statusCode,
    ).toBe(200);

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: auth,
      payload: { currentPassword: 'xato-parol-1', newPassword: 'yangi-parol-2026' },
    });
    expect(wrong.statusCode).toBe(400);

    const changed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: auth,
      cookies: { [REFRESH_COOKIE]: cur.cookie },
      payload: { currentPassword: DEFAULT_SEED_PASSWORD, newPassword: 'yangi-parol-2026' },
    });
    expect(changed.statusCode).toBe(200);
    expect(
      (await app.inject({ method: 'GET', url: '/__test/admin-only', headers: auth })).statusCode,
    ).toBe(200);

    // boshqa qurilma sessiyasi yopildi, joriysi ishlaydi
    const otherRefresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { [REFRESH_COOKIE]: other.cookie },
    });
    expect(otherRefresh.statusCode).toBe(401);
    const curRefresh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { [REFRESH_COOKIE]: cur.cookie },
    });
    expect(curRefresh.statusCode).toBe(200);

    expect((await login(phone, DEFAULT_SEED_PASSWORD, '10.9.9.9')).statusCode).toBe(401);
    expect((await login(phone, 'yangi-parol-2026', '10.9.9.9')).statusCode).toBe(200);
    await app.close();
  });

  it('PATCH /auth/me — til saqlanadi', async () => {
    const { accessToken } = await loginOk(phoneOf('ADMIN'));
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { locale: 'ru' },
    });
    expect(res.json()).toMatchObject({ locale: 'ru' });
    await app.close();
  });

  it('v2: diler arizasi (/public/dealer-application) olib tashlangan — 404', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/public/dealer-application',
      payload: { companyName: 'X' },
    });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it('refresh_tokens: bazada xom token emas, faqat xesh', async () => {
    const { cookie } = await loginOk(phoneOf('ADMIN'));
    const rows = await database.db
      .select()
      .from(s.refreshTokens)
      .where(isNull(s.refreshTokens.revokedAt));
    expect(rows.some((r) => r.tokenHash === cookie)).toBe(false);
    expect(rows.every((r) => /^[0-9a-f]{64}$/.test(r.tokenHash))).toBe(true);
    await app.close();
  });
});

describe.skipIf(!url)('Swagger productionda — faqat ADMIN', () => {
  it('anonim 403, ADMIN cookie/Bearer bilan 200, AGENT 403', async () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      DATABASE_URL: url,
      DOCS_ENABLED: 'true',
      JWT_ACCESS_SECRET: 'a'.repeat(40),
      JWT_REFRESH_SECRET: 'b'.repeat(40),
      UPLOAD_DIR: '/tmp/barff-uploads',
      LICENSE_SECRET: 'c'.repeat(40),
    });
    const app = await buildApp({ env, database: createDatabase(url ?? ''), logger: false });
    const adminPhone = SEED_STAFF[0]?.phone ?? '';
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone: adminPhone, password: 'yangi-parol-2026' },
    });
    // ADMIN paroli oldingi testda o'zgarmagan — standart parol.
    const res =
      loginRes.statusCode === 200
        ? loginRes
        : await app.inject({
            method: 'POST',
            url: '/api/v1/auth/login',
            payload: { phone: adminPhone, password: DEFAULT_SEED_PASSWORD },
          });
    expect(res.statusCode).toBe(200);
    const cookie = refreshCookie(res);
    expect(cookie?.secure).toBe(true);
    const access = authTokenResponseSchema.parse(res.json()).accessToken;

    expect((await app.inject({ method: 'GET', url: '/api/docs/json' })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/api/docs/' })).statusCode).toBe(403);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/docs/json',
          cookies: { [REFRESH_COOKIE]: cookie?.value ?? '' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/docs/json',
          headers: { authorization: `Bearer ${access}` },
        })
      ).statusCode,
    ).toBe(200);

    const dealer = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone: AGENT_PHONE, password: DEFAULT_SEED_PASSWORD },
    });
    const dc = refreshCookie(dealer)?.value ?? '';
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/docs/json',
          cookies: { [REFRESH_COOKIE]: dc },
        })
      ).statusCode,
    ).toBe(403);
    await app.close();
  });
});
