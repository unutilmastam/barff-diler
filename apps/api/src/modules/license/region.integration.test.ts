import { authTokenResponseSchema, vendorRegionSchema, type RegionSettings } from '@barff/shared';
import bcrypt from 'bcryptjs';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_STAFF } from '../../db/seed-data';
import { ulid } from '../../lib/ulid';
import { RegionService } from './region';

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const ADMIN = phone('admin');
const VENDOR = '+998917111911';
const UZ_IP = '84.54.64.1';
const RU_IP = '77.88.8.8';
const OTHER_IP = '8.8.8.8';
const HOST = 'diler.barff.uz';

describe.skipIf(!url)('B95: davlat va domen cheklovi (SMY boshqaradi)', () => {
  let database: Database;
  let app: FastifyInstance;
  const tokens = new Map<string, string>();

  const token = async (p: string) => {
    const cached = tokens.get(p);
    if (cached) return cached;
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { host: HOST },
      payload: { phone: p, password: DEFAULT_SEED_PASSWORD },
    });
    const t = authTokenResponseSchema.parse(res.json()).accessToken;
    tokens.set(p, t);
    return t;
  };
  const req = async (
    p: string,
    method: 'GET' | 'PUT' | 'PATCH',
    path: string,
    o: { ip?: string; host?: string; body?: unknown } = {},
  ) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: {
        authorization: `Bearer ${await token(p)}`,
        host: o.host ?? HOST,
        ...(o.ip ? { 'x-forwarded-for': o.ip } : {}),
      },
      ...(o.body === undefined ? {} : { payload: o.body as Record<string, unknown> }),
    });
  const save = async (settings: RegionSettings, ip = UZ_IP) => {
    const res = await req(VENDOR, 'PUT', '/vendor/region', { ip, body: settings });
    expect(res.statusCode, res.body).toBe(200);
    return vendorRegionSchema.parse(res.json());
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    await database.db.insert(s.users).values({
      publicId: ulid(),
      phone: VENDOR,
      passwordHash: await bcrypt.hash(DEFAULT_SEED_PASSWORD, 4),
      fullName: 'MOCK SMY',
      role: 'VENDOR',
    });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', RATE_LIMIT_MAX: '1000000' }),
      database,
      region: new RegionService(database.db, { production: true }),
      logger: false,
    });
    await app.ready();
  });

  afterAll(async () => {
    await seed(database, { reset: true, log: () => undefined });
    await app.close();
  });

  it('standart: domen qulfi yoqiq, IP tekshiruvi o‘chiq', async () => {
    expect((await req(ADMIN, 'GET', '/products', { ip: RU_IP })).statusCode).toBe(200);
    const foreign = await req(ADMIN, 'GET', '/products', { host: 'barff.tj' });
    expect(foreign.statusCode).toBe(402);
    expect(foreign.json()).toMatchObject({
      error: { code: 'SUBSCRIPTION_EXPIRED', details: { region: 'DOMAIN' } },
    });
    // barff.uz.evil.com kabi hiyla ishlamaydi.
    expect((await req(ADMIN, 'GET', '/products', { host: 'barff.uz.evil.com' })).statusCode).toBe(
      402,
    );
    expect((await req(ADMIN, 'GET', '/products', { host: 'localhost' })).statusCode).toBe(200);
    // SMY egasi begona domenda ham ishlaydi.
    expect((await req(VENDOR, 'GET', '/about', { host: 'barff.tj' })).statusCode).toBe(200);
  });

  it('Rossiya o‘chirilsa — u yerdan ishlamaydi; SMY Control Rossiyadan ham ishlaydi', async () => {
    expect((await req(ADMIN, 'PUT', '/vendor/region', { body: {} })).statusCode).toBe(403);
    const view = await save({
      ipCheck: true,
      countries: { UZ: true, TJ: false, RU: false, OTHER: false },
      domainLock: true,
      mapUzOnly: true,
    });
    expect(view.you.country).toBe('UZ');
    expect(view.youWouldBeBlocked).toBe(false);

    expect((await req(ADMIN, 'GET', '/products', { ip: UZ_IP })).statusCode).toBe(200);
    const ru = await req(ADMIN, 'GET', '/products', { ip: RU_IP });
    expect(ru.statusCode).toBe(402);
    expect(ru.json()).toMatchObject({ error: { details: { region: 'COUNTRY', country: 'RU' } } });
    expect((await req(ADMIN, 'GET', '/products', { ip: OTHER_IP })).statusCode).toBe(402);
    // Ichki manzil (server o'zi) — tekshirilmaydi.
    expect((await req(ADMIN, 'GET', '/products', { ip: '10.0.0.5' })).statusCode).toBe(200);

    // Ilova ekran ko'rsatishi uchun holat ochiq.
    const st = await req(ADMIN, 'GET', '/license/status', { ip: RU_IP });
    expect(st.statusCode).toBe(200);
    expect(st.json()).toMatchObject({
      region: { blocked: 'COUNTRY', country: 'RU', mapUzOnly: true },
    });

    // SMY Control egasi Rossiyada: hamma narsa ishlaydi, sozlamani qaytarib yoqa oladi.
    expect((await req(VENDOR, 'GET', '/vendor/usage', { ip: RU_IP })).statusCode).toBe(200);
    expect((await req(VENDOR, 'GET', '/about', { ip: RU_IP })).statusCode).toBe(200);
    const fromRu = await req(VENDOR, 'GET', '/vendor/region', { ip: RU_IP });
    const v = vendorRegionSchema.parse(fromRu.json());
    expect(v.youWouldBeBlocked).toBe(true);
    expect(v.blocked.some((b) => b.country === 'RU' && b.reason === 'COUNTRY')).toBe(true);

    const back = await save(
      { ...v.settings, countries: { ...v.settings.countries, RU: true } },
      RU_IP,
    );
    expect(back.youWouldBeBlocked).toBe(false);
    expect((await req(ADMIN, 'GET', '/products', { ip: RU_IP })).statusCode).toBe(200);
  });

  it('magazin manzili faqat O‘zbekiston hududida (yoqilganda)', async () => {
    const [shop] = await database.db.select({ id: s.shops.publicId }).from(s.shops).limit(1);
    if (!shop) throw new Error('seed');
    const dushanbe = await req(ADMIN, 'PATCH', `/shops/${shop.id}`, {
      body: { lat: 38.56, lng: 68.78 },
    });
    expect(dushanbe.statusCode).toBe(400);
    expect(dushanbe.body).toMatch(/O‘zbekiston/);
    const tashkent = await req(ADMIN, 'PATCH', `/shops/${shop.id}`, {
      body: { lat: 41.311, lng: 69.279 },
    });
    expect(tashkent.statusCode, tashkent.body).toBe(200);

    const cur = vendorRegionSchema.parse((await req(VENDOR, 'GET', '/vendor/region')).json());
    await save({ ...cur.settings, mapUzOnly: false });
    expect(
      (await req(ADMIN, 'PATCH', `/shops/${shop.id}`, { body: { lat: 38.56, lng: 68.78 } }))
        .statusCode,
    ).toBe(200);
  });
});
