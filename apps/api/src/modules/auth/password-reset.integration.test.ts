import { authTokenResponseSchema } from '@barff/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_STAFF } from '../../db/seed-data';
import { Throttle } from '../../lib/throttle';
import type { MailMessage, MailSend } from '../mail/service';

const url = process.env.TEST_DATABASE_URL;

const phoneOf = (role: string) => {
  const u = SEED_STAFF.find((x) => x.role === role);
  if (!u) throw new Error(role);
  return u.phone;
};

const SMTP = {
  host: 'mail.example.test',
  port: 465,
  secure: true,
  user: 'noreply@example.test',
  password: 'mock-smtp-pass',
  fromName: 'BARFF',
};

describe.skipIf(!url)('B61: pochta va parolni tiklash (MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  let sent: { smtp: Parameters<MailSend>[0]; msg: MailMessage }[];
  let failSend: Error | null;

  const loginOk = async (phone: string, password = DEFAULT_SEED_PASSWORD) => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone, password },
    });
    expect(res.statusCode, res.body).toBe(200);
    return authTokenResponseSchema.parse(res.json()).accessToken;
  };
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });

  const configureMail = async (token: string) => {
    const res = await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/mail',
      headers: auth(token),
      payload: SMTP,
    });
    expect(res.statusCode, res.body).toBe(200);
  };
  const setEmail = (token: string, email: string | null) =>
    app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers: auth(token),
      payload: { email },
    });
  const forgot = (email: string) =>
    app.inject({ method: 'POST', url: '/api/v1/auth/password/forgot', payload: { email } });
  const reset = (token: string, newPassword: string) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token, newPassword },
    });
  const tokenFromMail = () => {
    const m = /token=([\w-]{43})/.exec(sent.at(-1)?.msg.text ?? '');
    if (!m?.[1]) throw new Error('xatda havola yo‘q');
    return m[1];
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
  });

  beforeEach(async () => {
    await seed(database, { reset: true, log: () => undefined });
    sent = [];
    failSend = null;
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test' }),
      database: createDatabase(url ?? ''),
      loginThrottle: new Throttle(),
      resetThrottle: new Throttle(),
      mailSend: (smtp, msg) => {
        if (failSend) return Promise.reject(failSend);
        sent.push({ smtp, msg });
        return Promise.resolve();
      },
    });
  });

  afterEach(async () => {
    await app.close();
  });

  afterAll(async () => {
    await database.close();
  });

  it('admin pochtasini qo‘shadi, o‘zgartiradi va olib tashlaydi; boshqa rol — 403', async () => {
    const admin = await loginOk(phoneOf('ADMIN'));
    const res = await setEmail(admin, '  Boss@Example.TEST ');
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ email: 'boss@example.test' });
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: auth(admin) });
    expect(me.json()).toMatchObject({ email: 'boss@example.test' });

    expect((await setEmail(admin, 'pochta-emas')).statusCode).toBe(400);
    expect((await setEmail(admin, null)).json()).toMatchObject({ email: null });

    const agent = await loginOk(phoneOf('AGENT'));
    expect((await setEmail(agent, 'agent@example.test')).statusCode).toBe(403);
  });

  it('band pochta — 409', async () => {
    const [agent] = await database.db
      .select({ id: s.users.id })
      .from(s.users)
      .where(eq(s.users.phone, phoneOf('AGENT')));
    await database.db
      .update(s.users)
      .set({ email: 'band@example.test' })
      .where(eq(s.users.id, agent?.id ?? 0));
    const admin = await loginOk(phoneOf('ADMIN'));
    const res = await setEmail(admin, 'band@example.test');
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { message: 'Bu elektron pochta band' } });
  });

  it('SMTP sozlamasi: parol qaytmaydi, bazada shifrlangan; faqat ADMIN', async () => {
    const admin = await loginOk(phoneOf('ADMIN'));
    const before = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/mail',
      headers: auth(admin),
    });
    expect(before.json()).toMatchObject({ configured: false, canStore: true });

    await configureMail(admin);
    const after = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/mail',
      headers: auth(admin),
    });
    expect(after.json()).toMatchObject({
      configured: true,
      host: SMTP.host,
      user: SMTP.user,
      hasPassword: true,
    });
    expect(after.body).not.toContain(SMTP.password);
    const [row] = await database.db
      .select({ value: s.settings.value })
      .from(s.settings)
      .where(eq(s.settings.key, 'mail.smtp'));
    expect(JSON.stringify(row?.value)).not.toContain(SMTP.password);

    // Parolsiz qayta saqlash — eski parol qoladi.
    const noPass = { ...SMTP, password: undefined };
    await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/mail',
      headers: auth(admin),
      payload: { ...noPass, fromName: 'BARFF Diler' },
    });
    const test = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/mail/test',
      headers: auth(admin),
      payload: { to: 'boss@example.test' },
    });
    expect(test.statusCode, test.body).toBe(200);
    expect(sent[0]?.smtp).toMatchObject({
      pass: SMTP.password,
      from: '"BARFF Diler" <noreply@example.test>',
    });

    failSend = new Error('535 Authentication failed');
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/mail/test',
      headers: auth(admin),
      payload: { to: 'boss@example.test' },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.body).toContain('535');

    const agent = await loginOk(phoneOf('AGENT'));
    for (const method of ['GET', 'PUT', 'DELETE'] as const) {
      const res = await app.inject({
        method,
        url: '/api/v1/admin/mail',
        headers: auth(agent),
        ...(method === 'PUT' ? { payload: SMTP } : {}),
      });
      expect(res.statusCode).toBe(403);
    }

    const del = await app.inject({
      method: 'DELETE',
      url: '/api/v1/admin/mail',
      headers: auth(admin),
    });
    expect(del.json()).toMatchObject({ configured: false });
  });

  it('parolni unutdim → xat → yangi parol; havola bir marta; eski sessiyalar yopiladi', async () => {
    const admin = await loginOk(phoneOf('ADMIN'));
    await configureMail(admin);
    await setEmail(admin, 'boss@example.test');

    const res = await forgot('BOSS@example.test');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.msg.to).toBe('boss@example.test');
    expect(sent[0]?.msg.text).toContain('/admin/reset-password?token=');
    const token = tokenFromMail();

    // Bazada xom token yo'q.
    const rows = await database.db.select().from(s.passwordResets);
    expect(JSON.stringify(rows)).not.toContain(token);

    expect((await reset(token, 'qisqa')).statusCode).toBe(400);
    const ok = await reset(token, 'yangi-parol-2026');
    expect(ok.statusCode, ok.body).toBe(200);
    expect((await reset(token, 'yana-bir-parol-2026')).statusCode).toBe(400);

    // Eski parol endi ishlamaydi.
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone: phoneOf('ADMIN'), password: DEFAULT_SEED_PASSWORD },
    });
    expect(login.statusCode).toBe(401);
    await loginOk(phoneOf('ADMIN'), 'yangi-parol-2026');
  });

  it('yangi so‘rov eski havolani bekor qiladi; muddati o‘tgan havola ishlamaydi', async () => {
    const admin = await loginOk(phoneOf('ADMIN'));
    await configureMail(admin);
    await setEmail(admin, 'boss@example.test');

    await forgot('boss@example.test');
    const first = tokenFromMail();
    await forgot('boss@example.test');
    const second = tokenFromMail();
    expect(first).not.toBe(second);
    expect((await reset(first, 'yangi-parol-2026')).statusCode).toBe(400);

    await database.db.update(s.passwordResets).set({ expiresAt: new Date(Date.now() - 1000) });
    const expired = await reset(second, 'yangi-parol-2026');
    expect(expired.statusCode).toBe(400);
    expect(expired.body).toContain('Havola');
  });

  it('noma’lum pochta va sozlanmagan SMTP — javob bir xil, xat yo‘q', async () => {
    const admin = await loginOk(phoneOf('ADMIN'));
    await setEmail(admin, 'boss@example.test');
    // SMTP sozlanmagan.
    expect((await forgot('boss@example.test')).json()).toEqual({ ok: true });
    await configureMail(admin);
    const unknown = await forgot('hech-kim@example.test');
    expect(unknown.statusCode).toBe(200);
    expect(unknown.json()).toEqual({ ok: true });
    expect(sent).toHaveLength(0);
    // Noto'g'ri token formati — 400.
    expect((await reset('abc', 'yangi-parol-2026')).statusCode).toBe(400);
  });

  it('SMTP xatosi — javob baribir ok (pochta borligi oshkor qilinmaydi)', async () => {
    const admin = await loginOk(phoneOf('ADMIN'));
    await configureMail(admin);
    await setEmail(admin, 'boss@example.test');
    failSend = new Error('ECONNREFUSED');
    const res = await forgot('boss@example.test');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });
});
