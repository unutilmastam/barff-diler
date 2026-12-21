import {
  authTokenResponseSchema,
  passkeyListSchema,
  passkeyOptionsResponseSchema,
} from '@barff/shared';
import type * as WebAuthn from '@simplewebauthn/server';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_STAFF } from '../../db/seed-data';
import { ulid } from '../../lib/ulid';
import { deviceLabel } from './passkey';

// Kriptografiya — kutubxonaning o'z testlarida; bu yerda oqim, ruxsat va bir martalik chipta.
const verifyRegistrationResponse = vi.fn();
const verifyAuthenticationResponse = vi.fn();
vi.mock('@simplewebauthn/server', async (orig) => ({
  ...(await orig<typeof WebAuthn>()),
  verifyRegistrationResponse: (...a: unknown[]) => verifyRegistrationResponse(...a) as unknown,
  verifyAuthenticationResponse: (...a: unknown[]) => verifyAuthenticationResponse(...a) as unknown,
}));

const url = process.env.TEST_DATABASE_URL;
const VENDOR = '+998917111911';
const ADMIN = SEED_STAFF.find((u) => u.key === 'admin')?.phone ?? '';
const CRED = 'Y3JlZC1pZC0x';

const regResponse = {
  id: CRED,
  rawId: CRED,
  type: 'public-key',
  clientExtensionResults: {},
  response: { clientDataJSON: 'abc', attestationObject: 'def', transports: ['internal'] },
};
const authResponse = {
  id: CRED,
  rawId: CRED,
  type: 'public-key',
  clientExtensionResults: {},
  response: { clientDataJSON: 'abc', authenticatorData: 'def', signature: 'ghi' },
};

describe.skipIf(!url)('B98: Face ID (passkey) — SMY Control', () => {
  let database: Database;
  let app: FastifyInstance;

  const login = async (phone: string) => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone, password: DEFAULT_SEED_PASSWORD },
    });
    if (res.statusCode !== 200) throw new Error(`login ${phone}: ${res.body}`);
    return authTokenResponseSchema.parse(res.json()).accessToken;
  };
  const call = (
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    token?: string,
    payload?: object,
  ) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { host: 'diler.barff.uz', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(payload ? { payload } : {}),
    });

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    const [had] = await database.db
      .select({ id: s.users.id })
      .from(s.users)
      .where(eq(s.users.phone, VENDOR));
    if (!had) {
      await database.db.insert(s.users).values({
        publicId: ulid(),
        phone: VENDOR,
        passwordHash: await bcrypt.hash(DEFAULT_SEED_PASSWORD, 4),
        fullName: 'MOCK SMY',
        role: 'VENDOR',
      });
    }
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', DATABASE_URL: url }),
      database,
      logger: false,
    });
    await app.ready();
  });

  afterAll(async () => {
    await seed(database, { reset: true, log: () => undefined });
    await app.close();
  });

  it('qurilma nomi User-Agent dan', () => {
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('iPhone');
    expect(deviceLabel(undefined)).toBe('Qurilma');
  });

  it('qo‘shish → ro‘yxat → Face ID bilan kirish → o‘chirish', async () => {
    const token = await login(VENDOR);
    const opt = await call('POST', '/auth/passkey/register/options', token);
    expect(opt.statusCode, opt.body).toBe(200);
    const reg = passkeyOptionsResponseSchema.parse(opt.json());
    expect(reg.options).toMatchObject({ rp: { id: 'diler.barff.uz', name: 'SMY Control' } });

    verifyRegistrationResponse.mockResolvedValueOnce({
      verified: true,
      registrationInfo: {
        credential: {
          id: CRED,
          publicKey: new Uint8Array([1, 2, 3]),
          counter: 0,
          transports: ['internal'],
        },
      },
    });
    const created = await call('POST', '/auth/passkey/register/verify', token, {
      ticket: reg.ticket,
      response: regResponse,
    });
    expect(created.statusCode, created.body).toBe(201);
    expect(verifyRegistrationResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedChallenge: reg.options.challenge,
        expectedRPID: 'diler.barff.uz',
        requireUserVerification: true,
      }),
    );
    // Chipta bir martalik.
    const again = await call('POST', '/auth/passkey/register/verify', token, {
      ticket: reg.ticket,
      response: regResponse,
    });
    expect(again.statusCode).toBe(400);

    const list = passkeyListSchema.parse((await call('GET', '/auth/passkeys', token)).json());
    expect(list.items).toHaveLength(1);
    expect(list.items[0]?.lastUsedAt).toBeNull();

    // Kirish (tokensiz).
    const lo = passkeyOptionsResponseSchema.parse(
      (await call('POST', '/auth/passkey/login/options')).json(),
    );
    verifyAuthenticationResponse.mockResolvedValueOnce({
      verified: true,
      authenticationInfo: { newCounter: 0 },
    });
    const ok = await call('POST', '/auth/passkey/login/verify', undefined, {
      ticket: lo.ticket,
      response: authResponse,
    });
    expect(ok.statusCode, ok.body).toBe(200);
    const body = authTokenResponseSchema.parse(ok.json());
    expect(body.user.role).toBe('VENDOR');
    expect(ok.headers['set-cookie']).toBeDefined();

    // Qayta yuborish (replay) — rad.
    const replay = await call('POST', '/auth/passkey/login/verify', undefined, {
      ticket: lo.ticket,
      response: authResponse,
    });
    expect(replay.statusCode).toBe(401);

    // Imzo noto'g'ri — rad.
    const lo2 = passkeyOptionsResponseSchema.parse(
      (await call('POST', '/auth/passkey/login/options')).json(),
    );
    verifyAuthenticationResponse.mockRejectedValueOnce(new Error('bad signature'));
    const bad = await call('POST', '/auth/passkey/login/verify', undefined, {
      ticket: lo2.ticket,
      response: authResponse,
    });
    expect(bad.statusCode).toBe(401);

    // Ro'yxatdan o'tish chiptasi kirish uchun yaramaydi.
    const cross = await call('POST', '/auth/passkey/login/verify', undefined, {
      ticket: reg.ticket,
      response: authResponse,
    });
    expect(cross.statusCode).toBe(401);

    const used = passkeyListSchema.parse(
      (await call('GET', '/auth/passkeys', body.accessToken)).json(),
    );
    expect(used.items[0]?.lastUsedAt).not.toBeNull();

    const id = used.items[0]?.id ?? '';
    const admin = await login(ADMIN);
    expect((await call('DELETE', `/auth/passkeys/${id}`, admin)).statusCode).toBe(403);
    expect((await call('DELETE', `/auth/passkeys/${id}`, token)).statusCode).toBe(200);
    expect(
      passkeyListSchema.parse((await call('GET', '/auth/passkeys', token)).json()).items,
    ).toHaveLength(0);
  });

  it('VENDOR bo‘lmagan foydalanuvchining kaliti bilan kirib bo‘lmaydi', async () => {
    const [adminRow] = await database.db
      .select({ id: s.users.id })
      .from(s.users)
      .where(eq(s.users.phone, ADMIN));
    await database.db.insert(s.passkeys).values({
      publicId: ulid(),
      userId: adminRow?.id ?? 0,
      credentialId: 'YWRtaW4tY3JlZA',
      publicKey: 'AQID',
      label: 'x',
    });
    const lo = passkeyOptionsResponseSchema.parse(
      (await call('POST', '/auth/passkey/login/options')).json(),
    );
    verifyAuthenticationResponse.mockResolvedValueOnce({
      verified: true,
      authenticationInfo: { newCounter: 0 },
    });
    const res = await call('POST', '/auth/passkey/login/verify', undefined, {
      ticket: lo.ticket,
      response: { ...authResponse, id: 'YWRtaW4tY3JlZA', rawId: 'YWRtaW4tY3JlZA' },
    });
    expect(res.statusCode).toBe(401);
  });
});
