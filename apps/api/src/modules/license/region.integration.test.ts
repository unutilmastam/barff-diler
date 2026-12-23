import { authTokenResponseSchema, type RegionSettings } from '@barff/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_STAFF } from '../../db/seed-data';
import { RegionService } from './region';

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const ADMIN = phone('admin');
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
  let region: RegionService;
  /** B110: hudud sozlamasi faqat SMY Control'dan keladi (connector → region.apply). */
  const save = async (settings: RegionSettings) => {
    await region.apply(settings);
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    region = new RegionService(database.db, { production: true });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', RATE_LIMIT_MAX: '1000000' }),
      database,
      region,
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
  });

  it('Rossiya o‘chirilsa (SMY sozlamasi) — u yerdan ishlamaydi; qayta yoqilsa ishlaydi', async () => {
    expect((await req(ADMIN, 'PUT', '/vendor/region', { body: {} })).statusCode).toBe(404);
    const settings: RegionSettings = {
      ipCheck: true,
      countries: { UZ: true, TJ: false, RU: false, OTHER: false },
      domainLock: true,
      mapUzOnly: true,
    };
    await save(settings);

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

    // Bloklangan urinishlar SMY hisobotiga yoziladi.
    expect(region.blockedLog().some((b) => b.country === 'RU' && b.reason === 'COUNTRY')).toBe(
      true,
    );
    await save({ ...settings, countries: { ...settings.countries, RU: true } });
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

    await save({ ...(await region.settings()), mapUzOnly: false });
    expect(
      (await req(ADMIN, 'PATCH', `/shops/${shop.id}`, { body: { lat: 38.56, lng: 68.78 } }))
        .statusCode,
    ).toBe(200);
  });
});
