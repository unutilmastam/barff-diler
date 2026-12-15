import { ErrorCode, apiErrorSchema } from '@barff/shared';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildApp } from './app';
import { DEFAULT_PROD_UPLOAD_DIR, loadEnv, uploadDir } from './config';
import { AppError } from './lib/errors';

const testEnv = (extra: Record<string, string> = {}) => loadEnv({ NODE_ENV: 'test', ...extra });

describe('API asos', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp({ env: testEnv() });
    // Test uchun vaqtinchalik yo'llar (xato formatini tekshirish).
    app.get('/__test/app-error', () => {
      throw AppError.conflict('Versiya mos emas', { version: 3 });
    });
    app.get('/__test/boom', () => {
      throw new Error('portladi');
    });
    app
      .withTypeProvider<ZodTypeProvider>()
      .post(
        '/__test/validate',
        { schema: { body: z.object({ qty: z.number().int().positive() }) } },
        (req) => ({ qty: req.body.qty }),
      );
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health — baza ulanmagan', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', db: 'not_configured', version: 'dev' });
  });

  it('404 — yagona xato formati va requestId', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/yoq',
      headers: { 'x-request-id': 'test-req-12345' },
    });
    expect(res.statusCode).toBe(404);
    const parsed = apiErrorSchema.parse(res.json());
    expect(parsed.error.code).toBe(ErrorCode.NOT_FOUND);
    expect(parsed.error.requestId).toBe('test-req-12345');
    expect(res.headers['x-request-id']).toBe('test-req-12345');
  });

  it("x-request-id yaroqsiz bo'lsa — yangisi yaratiladi", async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { 'x-request-id': '<script>' },
    });
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('AppError — kod, xabar, details', async () => {
    const res = await app.inject({ method: 'GET', url: '/__test/app-error' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      error: { code: ErrorCode.CONFLICT, message: 'Versiya mos emas', details: { version: 3 } },
    });
  });

  it('Zod validatsiya — 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({ method: 'POST', url: '/__test/validate', payload: { qty: -1 } });
    expect(res.statusCode).toBe(400);
    const parsed = apiErrorSchema.parse(res.json());
    expect(parsed.error.code).toBe(ErrorCode.VALIDATION_ERROR);
    expect(parsed.error.details).toMatchObject({ context: 'body' });
  });

  it('kutilmagan xato — 500 INTERNAL', async () => {
    const res = await app.inject({ method: 'GET', url: '/__test/boom' });
    expect(res.statusCode).toBe(500);
    expect(apiErrorSchema.parse(res.json()).error.code).toBe(ErrorCode.INTERNAL);
  });

  it('helmet xavfsizlik sarlavhalari', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['x-robots-tag']).toBe('noindex, nofollow, noarchive');
  });

  it('Swagger: /api/docs/json — OpenAPI 3.1, health yo‘li bor', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/docs/json' });
    expect(res.statusCode).toBe(200);
    const doc = z
      .object({ openapi: z.string(), paths: z.record(z.string(), z.unknown()) })
      .parse(res.json());
    expect(doc.openapi).toBe('3.1.0');
    expect(Object.keys(doc.paths)).toContain('/api/v1/health');
  });
});

describe('sozlamalar', () => {
  it('productionda Swagger o‘chiq', async () => {
    const app = await buildApp({
      env: testEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://u:p@localhost/db',
        JWT_ACCESS_SECRET: 'a'.repeat(40),
        JWT_REFRESH_SECRET: 'b'.repeat(40),
        LICENSE_SECRET: 'c'.repeat(40),
        UPLOAD_DIR: '/tmp/barff-uploads',
      }),
      logger: false,
    });
    const res = await app.inject({ method: 'GET', url: '/api/docs/json' });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it('productionda DATABASE_URL majburiy; UPLOAD_DIR yo‘q bo‘lsa — xavfsiz standart papka', () => {
    expect(() => testEnv({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
    const prod = testEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'mysql://u:p@localhost/db',
      JWT_ACCESS_SECRET: 'a'.repeat(40),
      JWT_REFRESH_SECRET: 'b'.repeat(40),
      LICENSE_SECRET: 'c'.repeat(40),
    });
    // Deploy almashtiradigan ilova papkasi ichida emas — uy papkasida
    expect(uploadDir(prod, '/home/u/barff-diler-api')).toEqual({
      dir: DEFAULT_PROD_UPLOAD_DIR,
      isDefault: true,
    });
    expect(DEFAULT_PROD_UPLOAD_DIR.startsWith('/home/u/barff-diler-api')).toBe(false);
    expect(uploadDir({ ...prod, UPLOAD_DIR: '/srv/up' })).toEqual({
      dir: '/srv/up',
      isDefault: false,
    });
    expect(uploadDir(testEnv({}), '/x').dir).toBe('/x/.uploads');
  });

  it('rate-limit — 429 RATE_LIMITED', async () => {
    const app = await buildApp({ env: testEnv({ RATE_LIMIT_MAX: '2' }) });
    app.get('/__test/ping', () => ({ ok: true }));
    await app.ready();
    const hit = () => app.inject({ method: 'GET', url: '/__test/ping' });
    await hit();
    await hit();
    const res = await hit();
    expect(res.statusCode).toBe(429);
    expect(apiErrorSchema.parse(res.json()).error.code).toBe(ErrorCode.RATE_LIMITED);
    // health monitoring cheklanmaydi
    for (let i = 0; i < 4; i++) {
      expect((await app.inject({ method: 'GET', url: '/api/v1/health' })).statusCode).toBe(200);
    }
    await app.close();
  });
});
