import { APP_ABOUT_SETTINGS_KEY, EMPTY_APP_ABOUT, REGION_DEFAULTS } from '@barff/shared';
import {
  CONNECT_HEADERS,
  syncRequestSchema,
  type ProjectConfig,
  type SyncRequest,
} from '@barff/shared/connect';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { createHmac, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { DEV_LICENSE_SECRET, loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { ulid } from '../../lib/ulid';
import { RegionService } from '../license/region';
import { LicenseService, SUBSCRIPTION_ROW_ID } from '../license/service';
import { RESET_KEY_KEY, SETUP_CONTROLS_KEY } from '../setup/controls';
import { SMY_STATE_KEY, SmyConnector, smyConfig, verifySmyLicense } from './connector';

const url = process.env.TEST_DATABASE_URL;
const VENDOR = '+998917111912';
const CONNECT_KEY = 'k'.repeat(43);

/** Soxta SMY Control: imzoni tekshiradi, litsenziyani Ed25519 bilan imzolaydi. */
function fakeSmy(privateKey: KeyObject) {
  const st = {
    requests: [] as SyncRequest[],
    imported: false,
    lastTime: 0,
    license: {
      iid: '',
      plan: 'Standart',
      paidUntil: '2027-06-30T18:59:59.999Z',
      graceDays: 3,
      manualLock: false,
      lockReason: null as string | null,
      monthlyFee: 500_000,
    },
    config: {
      version: 2,
      navHidden: true,
      region: { ...REGION_DEFAULTS, domainLock: false },
      about: { ...EMPTY_APP_ABOUT, telegram: 'smy_tech' },
      setupControls: { mockPurge: false, fullReset: true },
      resetKeyHash: 'b'.repeat(64),
      resetKeyCreatedAt: '2026-12-01T00:00:00.000Z',
      designs: {
        admin: { classic: true, soft: false },
        diler: { classic: false, soft: false, softClassic: true },
        ombor: { classic: false, soft: true },
        kuryer: { classic: true, soft: true },
      },
    } as ProjectConfig,
    payments: [] as unknown[],
    status: 200,
    konkurs: [] as { method?: string; path: string; actor: string; body?: unknown }[],
    konkursOn: false,
  };
  const token = (iat: number) => {
    const body = Buffer.from(JSON.stringify({ v: 1, pid: 'barff', ...st.license, iat })).toString(
      'base64url',
    );
    const sig = sign(null, Buffer.from(`smy1.${body}`), privateKey).toString('base64url');
    return `smy1.${body}.${sig}`;
  };
  const fetchFn: typeof fetch = (input, init) => {
    const headers = new Headers(init?.headers);
    const raw = typeof init?.body === 'string' ? init.body : '';
    const time = headers.get(CONNECT_HEADERS.time) ?? '';
    const expected = createHmac('sha256', CONNECT_KEY).update(`${time}.${raw}`).digest('hex');
    const target =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (target === 'https://smy.example.test/api/v1/connect/konkurs') {
      if (headers.get(CONNECT_HEADERS.signature) !== expected)
        return Promise.resolve(new Response('{}', { status: 401 }));
      const body = JSON.parse(raw) as {
        method?: string;
        path: string;
        actor: string;
        body?: unknown;
      };
      st.konkurs.push(body);
      if (!st.konkursOn) return Promise.resolve(new Response('{}', { status: 403 }));
      if (body.method) return Promise.resolve(Response.json({ ok: true, id: 1, total: 5 }));
      if (body.path === '/broadcasts')
        return Promise.resolve(
          Response.json({
            items: [
              {
                id: 2,
                actor: 'barff: MOCK Admin',
                audience: 'all',
                text: 'Salom',
                status: 'done',
                total: 5,
                sent: 5,
                failed: 0,
                createdAt: '2027-01-01T10:00:00.000Z',
                finishedAt: null,
              },
            ],
          }),
        );
      if (body.path === '/settings')
        return Promise.resolve(
          Response.json({
            settings: {
              contestTitle: 'BARFF Grand Giveaway',
              contestStart: null,
              contestEnd: '2027-03-01T00:00:00.000Z',
              welcomeText: 'Xush kelibsiz',
              rulesText: 'Qoidalar',
              helpText: 'Yordam',
              successText: 'Rahmat',
              closedText: 'Yopiq',
              paused: false,
              pausedText: 'To‘xtatilgan',
              notBarffText: 'BARFF emas',
              storageChannels: ['-100123456'],
              adminChatId: '12345',
            },
            bot: { connected: true, username: 'barff_konkurs_bot' },
            ai: { configured: true },
          }),
        );
      if (body.path.startsWith('/photos/'))
        return Promise.resolve(
          new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
            headers: { 'content-type': 'image/jpeg' },
          }),
        );
      return Promise.resolve(
        Response.json({
          total: 1,
          page: 1,
          size: 30,
          items: [
            {
              id: 7,
              code: 'BRF-0007',
              seq: 7,
              status: 'active',
              createdAt: '2026-12-30T10:00:00.000Z',
              tgId: '1',
              username: null,
              name: 'Ali',
              phone: '+998901234567',
              botBlocked: false,
              photoId: 3,
              photoStatus: 'ok',
              screenScore: null,
              note: null,
            },
          ],
        }),
      );
    }
    if (
      (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url) !==
        'https://smy.example.test/api/v1/connect/sync' ||
      headers.get(CONNECT_HEADERS.project) !== 'barff' ||
      headers.get(CONNECT_HEADERS.signature) !== expected ||
      Number(time) <= st.lastTime
    ) {
      return Promise.resolve(new Response('{"message":"rad"}', { status: 401 }));
    }
    st.lastTime = Number(time);
    if (st.status !== 200) return Promise.resolve(new Response('xato', { status: st.status }));
    const req = syncRequestSchema.parse(JSON.parse(raw));
    st.requests.push(req);
    if (req.import && !st.imported) {
      st.imported = true;
      st.license.iid = req.import.installId;
    }
    return Promise.resolve(
      Response.json({
        serverTime: new Date().toISOString(),
        license: token(Date.now()),
        publicKey: 'x',
        config: st.config,
        imported: st.imported,
        payments: st.payments,
      }),
    );
  };
  return { st, fetchFn };
}

describe.skipIf(!url)('B109: SMY Control ulagichi (MySQL)', () => {
  let database: Database;
  let license: LicenseService;
  let connector: SmyConnector;
  let app: FastifyInstance;
  const keys = generateKeyPairSync('ed25519');
  const x = keys.publicKey.export({ format: 'jwk' }).x ?? '';
  const smy = fakeSmy(keys.privateKey);
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: url,
    SMY_URL: 'https://smy.example.test/',
    SMY_PROJECT: 'barff',
    SMY_PUBLIC_KEY: x,
    SMY_CONNECT_KEY: CONNECT_KEY,
  });

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    await database.db.insert(s.users).values({
      publicId: ulid(),
      phone: VENDOR,
      passwordHash: await bcrypt.hash(DEFAULT_SEED_PASSWORD, 4),
      fullName: 'SMY TECHNOLOGY',
      role: 'VENDOR',
    });
    license = new LicenseService(database, DEV_LICENSE_SECRET, { cacheMs: 0 });
    await license.snapshot(true); // obuna qatori (sinov muddati) yaratiladi
    const { config } = smyConfig(env);
    if (!config) throw new Error('sozlama');
    connector = new SmyConnector(config, {
      database,
      license,
      region: new RegionService(database.db),
      system: { uploadDir: '/tmp/yoq', backupDir: '/tmp/yoq', diskLimitMb: null },
      fetch: smy.fetchFn,
    });
    app = await buildApp({ env, database, license, smy: connector, logger: false });
  });

  afterAll(async () => {
    await app.close();
  });

  it('sozlama: chala yoki noto‘g‘ri — o‘chiq, server to‘xtamaydi', () => {
    expect(smyConfig(loadEnv({ NODE_ENV: 'test' }))).toEqual({ config: null, problem: null });
    expect(smyConfig(loadEnv({ NODE_ENV: 'test', SMY_URL: 'https://a.uz' })).problem).toMatch(
      /to‘rttasi/,
    );
    expect(
      smyConfig(
        loadEnv({
          NODE_ENV: 'test',
          SMY_URL: 'https://a.uz',
          SMY_PROJECT: 'barff',
          SMY_PUBLIC_KEY: 'qisqa',
          SMY_CONNECT_KEY: CONNECT_KEY,
        }),
      ).problem,
    ).toMatch(/SMY_PUBLIC_KEY/);
  });

  it('birinchi ulanish: eski ma’lumot yuboriladi, litsenziya va sozlamalar qo‘llanadi', async () => {
    const [before] = await database.db.select().from(s.subscription);
    const out = await connector.sync();
    expect(out).toMatchObject({ ok: true, imported: true, configApplied: true });
    const req = smy.st.requests[0];
    expect(req?.import?.installId).toBe(before?.installId);
    expect(req?.import?.paidUntil).toBe(before?.paidUntil.toISOString());
    expect(req?.health).toBeDefined();

    const [row] = await database.db.select().from(s.subscription);
    expect(row?.paidUntil.toISOString()).toBe('2027-06-30T18:59:59.999Z');
    expect(row?.monthlyFee).toBe(500_000);
    const snap = await license.snapshot(true);
    expect(snap.signatureValid).toBe(true);

    const setting = async (key: string) =>
      (await database.db.select().from(s.settings).where(eq(s.settings.key, key)))[0]?.value;
    expect(await setting(SETUP_CONTROLS_KEY)).toEqual({
      mockPurge: false,
      fullReset: true,
      newYear: false,
      konkurs: false,
    });
    expect(await setting(RESET_KEY_KEY)).toEqual({
      hash: 'b'.repeat(64),
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    expect((await setting(APP_ABOUT_SETTINGS_KEY)) as { telegram: string }).toMatchObject({
      telegram: 'smy_tech',
    });
    expect(await setting('subscription_nav_hidden')).toBe(true);
    // B113: dizayn ruxsati saqlanadi va obuna holati orqali ilovalarga yetadi.
    expect((await license.licenseStatus('AGENT')).designs).toBeDefined();
    const designs = await license.designPolicy();
    expect(designs.admin).toEqual({ classic: true, soft: false, softClassic: false });
    expect(designs.ombor).toEqual({ classic: false, soft: true, softClassic: false });
    expect(designs.kuryer).toEqual({ classic: true, soft: true, softClassic: false });
    expect(designs.diler).toEqual({ classic: false, soft: false, softClassic: true });
  });

  it('keyingi ulanish: import yuborilmaydi; blok va to‘lov SMY’dan keladi', async () => {
    smy.st.license.manualLock = true;
    smy.st.license.lockReason = 'To‘lov kechikdi';
    smy.st.payments = [
      {
        id: '01JCCCCCCCCCCCCCCCCCCCCCCC',
        amount: 1_000_000,
        months: 2,
        method: 'CASH',
        paidAt: '2026-12-20T07:00:00.000Z',
        periodFrom: '2027-01-01',
        periodTo: '2027-02-28',
        note: null,
        createdAt: '2026-12-20T07:00:00.000Z',
      },
    ];
    const out = await connector.sync();
    expect(out).toMatchObject({ ok: true, licenseChanged: true, configApplied: false });
    expect(smy.st.requests[1]?.import).toBeUndefined();
    expect((await license.snapshot(true)).status.state).toBe('SUSPENDED');
    const pays = await license.payments();
    expect(pays.map((p) => p.id)).toContain('01JCCCCCCCCCCCCCCCCCCCCCCC');

    // Takroriy to'lov ro'yxati ikki marta yozilmaydi; blok olinsa — tizim ochiladi.
    smy.st.license.manualLock = false;
    smy.st.license.lockReason = null;
    await connector.sync();
    expect((await license.payments()).filter((p) => p.id.startsWith('01JC'))).toHaveLength(1);
    expect((await license.snapshot(true)).status.state).toBe('ACTIVE');
  });

  it('B120: eski ilova versiyasi tashlab yuborgan sozlama yangi versiyada qayta qo‘llanadi', async () => {
    // Eski versiya: konkurs maydonini tanimagan, lekin configVersion ni saqlagan.
    await database.db
      .update(s.settings)
      .set({ value: { mockPurge: false, fullReset: true } })
      .where(eq(s.settings.key, SETUP_CONTROLS_KEY));
    const st = await connector.state();
    await database.db
      .update(s.settings)
      .set({ value: { ...st, configAppliedBy: 'eski-versiya' } })
      .where(eq(s.settings.key, SMY_STATE_KEY));
    smy.st.config = {
      ...smy.st.config,
      setupControls: { mockPurge: false, fullReset: true, newYear: false, konkurs: true },
    };
    const out = await connector.sync();
    expect(out).toMatchObject({ ok: true, configApplied: true });
    const [row] = await database.db
      .select({ value: s.settings.value })
      .from(s.settings)
      .where(eq(s.settings.key, SETUP_CONTROLS_KEY));
    expect(row?.value).toMatchObject({ konkurs: true });
    expect((await license.licenseStatus('ADMIN')).konkurs).toBe(true);
    // Shu versiyada qayta — qo'llanmaydi (versiya o'zgarmagan).
    expect(await connector.sync()).toMatchObject({ ok: true, configApplied: false });
    smy.st.config = {
      ...smy.st.config,
      setupControls: { mockPurge: false, fullReset: true, newYear: false, konkurs: false },
    };
    await database.db
      .update(s.settings)
      .set({ value: { mockPurge: false, fullReset: true } })
      .where(eq(s.settings.key, SETUP_CONTROLS_KEY));
  });

  it('SMY ishlamasa — oxirgi holat saqlanadi, xato yoziladi', async () => {
    smy.st.status = 503;
    const out = await connector.sync();
    expect(out.ok).toBe(false);
    expect((await connector.state()).lastError).toMatch(/503/);
    expect((await license.snapshot(true)).status.state).toBe('ACTIVE');
    smy.st.status = 200;
  });

  it('soxta litsenziya rad etiladi', () => {
    const other = generateKeyPairSync('ed25519');
    const body = Buffer.from(JSON.stringify({ v: 1, pid: 'barff' })).toString('base64url');
    const sig = sign(null, Buffer.from(`smy1.${body}`), other.privateKey).toString('base64url');
    const { config } = smyConfig(env);
    if (!config) throw new Error('sozlama');
    expect(verifySmyLicense(`smy1.${body}.${sig}`, config.publicKey)).toBeNull();
    expect(verifySmyLicense('smy1.buzuq', config.publicKey)).toBeNull();
  });

  it('B118: konkurs — SMY ruxsati bo‘lmasa yopiq; yoqilsa imzolangan so‘rov, faqat ADMIN', async () => {
    const SEED = (await import('../../db/seed-data')).SEED_STAFF;
    const token = async (key: string) => {
      const phone = SEED.find((u) => u.key === key)?.phone ?? '';
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { phone, password: DEFAULT_SEED_PASSWORD },
      });
      return res.json<{ accessToken: string }>().accessToken;
    };
    const admin = { authorization: `Bearer ${await token('admin')}` };
    const get = (url: string, headers = admin) =>
      app.inject({ method: 'GET', url: `/api/v1${url}`, headers });
    // o'chiq: SMY'ga so'rov ham ketmaydi
    const off = await get('/konkurs/participants');
    expect(off.statusCode).toBe(404);
    expect(off.json()).toMatchObject({ error: { details: { reason: 'KONKURS_OFF' } } });
    expect(smy.st.konkurs).toHaveLength(0);
    expect((await license.licenseStatus('ADMIN')).konkurs).toBe(false);

    await database.db
      .update(s.settings)
      .set({ value: { mockPurge: false, fullReset: true, newYear: false, konkurs: true } })
      .where(eq(s.settings.key, SETUP_CONTROLS_KEY));
    expect((await license.licenseStatus('ADMIN')).konkurs).toBe(true);
    expect((await license.licenseStatus('AGENT')).konkurs).toBe(false);
    // SMY hali ochmagan (403) — bo'lim yopiq
    expect((await get('/konkurs/participants')).statusCode).toBe(404);
    smy.st.konkursOn = true;
    const list = await get('/konkurs/participants?q=Ali&status=active&page=2');
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json()).toMatchObject({ total: 1, items: [{ code: 'BRF-0007', name: 'Ali' }] });
    expect(list.body).not.toContain('tgId');
    expect(smy.st.konkurs.at(-1)).toMatchObject({
      path: '/participants?page=2&size=30&q=Ali&status=active',
    });
    // B122: «Hammasi» — bo'sh status/qidiruv konkurs serveriga yuborilmaydi
    expect((await get('/konkurs/participants?q=&status=')).statusCode).toBe(200);
    expect(smy.st.konkurs.at(-1)).toMatchObject({ path: '/participants?page=1&size=30' });
    const photo = await get('/konkurs/photos/3');
    expect(photo.headers['content-type']).toBe('image/jpeg');
    expect(photo.rawPayload.length).toBe(3);
    // boshqa rollar — 403; noto'g'ri parametr — 400
    const agent = { authorization: `Bearer ${await token('agent1')}` };
    expect((await get('/konkurs/participants', agent)).statusCode).toBe(403);
    expect((await get('/konkurs/photos/abc')).statusCode).toBe(400);
    expect((await get('/konkurs/participants?status=hack')).statusCode).toBe(400);

    // B119: sovg'alar — ADMIN yozadi (imzolangan POST/PUT/DELETE), MANAGER faqat ko'radi
    const send = (method: 'POST' | 'PUT' | 'DELETE', url: string, payload?: object, h = admin) =>
      app.inject({ method, url: `/api/v1${url}`, headers: h, ...(payload ? { payload } : {}) });
    const add = await send('POST', '/konkurs/prizes', { title: 'Damas', imageBase64: 'QUJD' });
    expect(add.statusCode, add.body).toBe(200);
    expect(smy.st.konkurs.at(-1)).toMatchObject({
      method: 'POST',
      path: '/prizes',
      body: { title: 'Damas', description: null, imageBase64: 'QUJD' },
    });
    expect((await send('PUT', '/konkurs/prizes/4', { title: 'Nexia' })).statusCode).toBe(200);
    expect(smy.st.konkurs.at(-1)).toMatchObject({ method: 'PUT', path: '/prizes/4' });
    expect((await send('DELETE', '/konkurs/prizes/4')).statusCode).toBe(200);
    expect(smy.st.konkurs.at(-1)).toMatchObject({ method: 'DELETE', path: '/prizes/4' });
    expect((await send('POST', '/konkurs/prizes', { title: 'X' })).statusCode).toBe(400);
    const manager = { authorization: `Bearer ${await token('manager')}` };
    expect(
      (await send('POST', '/konkurs/prizes', { title: 'Damas', imageBase64: 'QUJD' }, manager))
        .statusCode,
    ).toBe(403);
    expect((await get('/konkurs/draws')).statusCode).toBe(404);

    // B121: boshqaruv — holat, o'chirish, e'lon, sozlamalar (faqat ruxsat etilgan kalitlar)
    const mod = await send('POST', '/konkurs/participants/7/status', {
      status: 'cancelled',
      note: 'Rasm boshqa',
      notify: true,
    });
    expect(mod.statusCode, mod.body).toBe(200);
    expect(smy.st.konkurs.at(-1)).toMatchObject({
      method: 'POST',
      path: '/participants/7/status',
      body: { status: 'cancelled', note: 'Rasm boshqa', notify: true },
    });
    expect((await send('DELETE', '/konkurs/participants/7?notify=1')).statusCode).toBe(200);
    expect(smy.st.konkurs.at(-1)).toMatchObject({
      method: 'DELETE',
      path: '/participants/7?notify=1',
    });
    const bc = await send('POST', '/konkurs/broadcasts', {
      audience: 'all',
      text: 'Yangi sovg‘a!',
    });
    expect(bc.json()).toEqual({ id: 1, total: 5 });
    expect((await get('/konkurs/broadcasts')).json()).toMatchObject({
      items: [{ id: 2, sent: 5 }],
    });
    const st = await get('/konkurs/settings');
    expect(st.statusCode, st.body).toBe(200);
    expect(st.json()).toMatchObject({
      settings: { contestTitle: 'BARFF Grand Giveaway' },
      bot: { connected: true },
    });
    expect(st.body).not.toContain('storageChannels');
    expect(st.body).not.toContain('adminChatId');
    const put = await app.inject({
      method: 'PUT',
      url: '/api/v1/konkurs/settings',
      headers: admin,
      payload: { paused: true, contestTitle: 'Yangi nom' },
    });
    expect(put.statusCode, put.body).toBe(200);
    // B123: to'xtatish (paused) admin ilovasidan yuborilmaydi
    expect(smy.st.konkurs.at(-2)).toMatchObject({
      method: 'PUT',
      path: '/settings',
      body: { contestTitle: 'Yangi nom' },
    });
    expect(smy.st.konkurs.at(-2)?.body).not.toHaveProperty('paused');
    const onlyPause = await app.inject({
      method: 'PUT',
      url: '/api/v1/konkurs/settings',
      headers: admin,
      payload: { paused: true },
    });
    expect(onlyPause.statusCode).toBe(400);
    // ruxsat etilmagan kalitlar olib tashlanadi, bo'sh — 400
    const junk = await app.inject({
      method: 'PUT',
      url: '/api/v1/konkurs/settings',
      headers: admin,
      payload: { storageChannels: ['@x'] },
    });
    expect(junk.statusCode).toBe(400);
    expect(
      (await send('POST', '/konkurs/broadcasts', { audience: 'all', text: 'Salom' }, manager))
        .statusCode,
    ).toBe(403);
  });

  it('B110: eski SMY yo‘llari yo‘q, VENDOR BARFF’ga kira olmaydi', async () => {
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone: VENDOR, password: DEFAULT_SEED_PASSWORD },
    });
    expect(login.statusCode).toBe(403);
    expect(login.body).toContain('smy.itcode.uz');
    const lock = await app.inject({ method: 'POST', url: '/api/v1/vendor/subscription/lock' });
    expect(lock.statusCode).toBe(404);
    expect((await database.db.select().from(s.subscription))[0]?.id).toBe(SUBSCRIPTION_ROW_ID);
  });
});
