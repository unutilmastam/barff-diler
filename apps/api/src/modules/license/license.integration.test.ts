import {
  apiErrorSchema,
  appAboutSchema,
  authTokenResponseSchema,
  licenseStatusSchema,
  tashkentDate,
  tashkentEndOfDay,
  addDays,
  vendorHealthSchema,
  vendorUsageSchema,
} from '@barff/shared';
import { vendorSystemSchema } from '@barff/shared/vendor-system';
import bcrypt from 'bcryptjs';
import { desc, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { DEV_LICENSE_SECRET, loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_STAFF } from '../../db/seed-data';
import { signLicense } from '../../lib/license';
import { ulid } from '../../lib/ulid';
import { memoryVendorNotifier } from '../../lib/vendor-telegram';
import { LicenseService, SUBSCRIPTION_ROW_ID, type RemoteLicense } from './service';
import { vendorSystem } from './system';
import { vendorHealth, vendorUsage } from './usage';
import { tmpdir } from 'node:os';

const url = process.env.TEST_DATABASE_URL;

const phoneOf = (role: string) => SEED_STAFF.find((u) => u.role === role)?.phone ?? '';
const ADMIN = phoneOf('ADMIN');
const OWNER = phoneOf('OWNER');
const AGENT = phoneOf('AGENT');
const WAREHOUSE = phoneOf('WAREHOUSE');
const VENDOR = '+998917111911';

/** Toshkent sanasi → shu kun 23:59:59 (paid_until). */
const endOf = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return tashkentEndOfDay({ y, m, d });
};

describe.skipIf(!url)('Obuna (litsenziya) API (MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  let license: LicenseService;
  /** Boshqariladigan "hozir" — 2027-03-10 12:00 Toshkent. */
  let clock = new Date('2027-03-10T07:00:00Z');
  const notifier = memoryVendorNotifier();
  const tokens = new Map<string, string>();

  const token = async (phone: string) => {
    const cached = tokens.get(phone);
    if (cached) return cached;
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone, password: DEFAULT_SEED_PASSWORD },
    });
    expect(res.statusCode, res.body).toBe(200);
    const t = authTokenResponseSchema.parse(res.json()).accessToken;
    tokens.set(phone, t);
    return t;
  };

  const as = async (
    phone: string,
    method: 'GET' | 'POST' | 'PATCH' | 'PUT',
    path: string,
    payload?: unknown,
  ) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${await token(phone)}` },
      ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
    });

  const db = () => database.db;

  /** Obuna qatorini to'g'ri imzo bilan o'zgartirish (VENDOR amali o'rniga, tez sozlash uchun). */
  const setSub = async (patch: Partial<typeof s.subscription.$inferInsert>) => {
    const [row] = await db().select().from(s.subscription).where(eq(s.subscription.id, 1));
    if (!row) throw new Error('obuna qatori yo‘q');
    const next = { ...row, ...patch };
    await db()
      .update(s.subscription)
      .set({ ...patch, signature: signLicense(DEV_LICENSE_SECRET, next) })
      .where(eq(s.subscription.id, 1));
    license.invalidate();
  };

  const status = async (phone = ADMIN) => {
    const res = await as(phone, 'GET', '/license/status');
    expect(res.statusCode, res.body).toBe(200);
    return licenseStatusSchema.parse(res.json());
  };

  const events = (type: (typeof s.subscriptionEvents.$inferSelect)['type']) =>
    db().select().from(s.subscriptionEvents).where(eq(s.subscriptionEvents.type, type));

  /** SMY litsenziyasi (applyRemote) — joriy qator asosida. */
  const remoteOf = async (patch: Partial<RemoteLicense>): Promise<RemoteLicense> => {
    const [row] = await db().select().from(s.subscription);
    if (!row) throw new Error('obuna qatori yo‘q');
    return {
      installId: row.installId,
      plan: row.plan,
      monthlyFee: row.monthlyFee,
      paidUntil: row.paidUntil,
      graceDays: row.graceDays,
      manualLock: false,
      lockReason: null,
      ...patch,
    };
  };

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    await db()
      .insert(s.users)
      .values({
        publicId: ulid(),
        phone: VENDOR,
        passwordHash: await bcrypt.hash(DEFAULT_SEED_PASSWORD, 4),
        fullName: 'SMY TECHNOLOGY',
        role: 'VENDOR',
      });
    license = new LicenseService(database, DEV_LICENSE_SECRET, {
      now: () => clock,
      cacheMs: 0,
      notifier,
    });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', DATABASE_URL: url }),
      database,
      license,
      logger: false,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    clock = new Date('2027-03-10T07:00:00Z');
    await setSub({
      paidUntil: endOf('2027-04-30'),
      graceDays: 3,
      manualLock: false,
      lockReason: null,
    });
  });

  it('birinchi o‘rnatish: 30 kunlik ACTIVE obuna, imzo to‘g‘ri', async () => {
    const fresh = new LicenseService(database, DEV_LICENSE_SECRET, { cacheMs: 0 });
    await db().delete(s.subscriptionEvents);
    await db().delete(s.subscription);
    // Birinchi ishga tushish (obuna qatori ham, hodisalar ham yo'q) — 30 kunlik sinov muddati
    const snap = await fresh.snapshot(true);
    expect(snap.signatureValid).toBe(true);
    expect(snap.status.state).toBe('ACTIVE');
    expect(snap.status.daysLeft).toBe(30);
    const [initial] = await events('EXTENDED');
    expect(initial?.meta).toMatchObject({ initial: true, days: 30 });
  });

  it('holat: hamma ko‘radi; summa — faqat ADMIN/OWNER (VENDOR ham)', async () => {
    const forAgent = await status(AGENT);
    expect(forAgent).toMatchObject({
      state: 'ACTIVE',
      reason: 'PAID',
      daysLeft: 51,
      fee: null,
      recentPayments: null,
    });
    expect(forAgent.paidUntil).toBe('2027-04-30T18:59:59.000Z');
    expect((await status(ADMIN)).fee).not.toBeNull();
    expect((await status(OWNER)).fee).not.toBeNull();
    expect((await status(WAREHOUSE)).fee).toBeNull();
    // Kirmagan — 401
    expect((await app.inject({ method: 'GET', url: '/api/v1/license/status' })).statusCode).toBe(
      401,
    );
  });

  it('to‘lovlar tarixi: ADMIN/OWNER 200, boshqalar 403; B110: eski /vendor/* yo‘q', async () => {
    expect((await as(ADMIN, 'GET', '/license/payments')).statusCode).toBe(200);
    expect((await as(OWNER, 'GET', '/license/payments')).statusCode).toBe(200);
    expect((await as(AGENT, 'GET', '/license/payments')).statusCode).toBe(403);
    for (const path of [
      '/vendor/subscription',
      '/vendor/usage',
      '/vendor/health',
      '/vendor/system',
    ]) {
      expect((await as(ADMIN, 'GET', path)).statusCode, path).toBe(404);
    }
    const vendor = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone: VENDOR, password: DEFAULT_SEED_PASSWORD },
    });
    expect(vendor.statusCode).toBe(403);
  });

  it('B64: SMY "Obuna" tugmasini yashiradi/ko‘rsatadi — obuna holati o‘zgarmaydi', async () => {
    const before = await status(ADMIN);
    expect(before.subscriptionNavHidden).toBe(false);
    await license.applyNavHidden(true);
    license.invalidate();
    const after = await status(ADMIN);
    expect(after.subscriptionNavHidden).toBe(true);
    expect({ ...after, subscriptionNavHidden: false }).toEqual(before);
    expect((await as(ADMIN, 'GET', '/license/payments')).statusCode).toBe(200);
    await license.applyNavHidden(false);
    license.invalidate();
    expect((await status(ADMIN)).subscriptionNavHidden).toBe(false);
  });

  it('EXPIRING (≤ 7 kun) va GRACE — tizim ishlaydi', async () => {
    await setSub({ paidUntil: endOf('2027-03-15') });
    expect(await status()).toMatchObject({ state: 'EXPIRING', daysLeft: 5 });
    expect((await as(AGENT, 'GET', '/products')).statusCode).toBe(200);

    clock = new Date('2027-03-16T07:00:00Z'); // muddatdan 1 kun keyin
    expect(await status()).toMatchObject({ state: 'GRACE', graceDaysLeft: 2 });
    expect((await as(AGENT, 'GET', '/products')).statusCode).toBe(200);
  });

  it('SUSPENDED: 402 SUBSCRIPTION_EXPIRED; istisnolar ishlaydi', async () => {
    await setSub({ paidUntil: endOf('2027-03-01') }); // grace 3 kun → 04.03 da tugagan
    const blocked = await as(AGENT, 'GET', '/products');
    expect(blocked.statusCode).toBe(402);
    expect(apiErrorSchema.parse(blocked.json()).error).toMatchObject({
      code: 'SUBSCRIPTION_EXPIRED',
      details: { reason: 'GRACE_OVER' },
    });
    expect((await as(ADMIN, 'GET', '/license/payments')).statusCode).toBe(402);
    // To'xtatilganda ham admin to'lov tarixini /license/status orqali ko'radi
    expect(Array.isArray((await status(ADMIN)).recentPayments)).toBe(true);
    // Istisnolar (docs/09 §3)
    expect((await app.inject({ method: 'GET', url: '/api/v1/health' })).statusCode).toBe(200);
    expect((await as(ADMIN, 'GET', '/auth/me')).statusCode).toBe(200);
    expect((await status(ADMIN)).state).toBe('SUSPENDED');
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone: WAREHOUSE, password: DEFAULT_SEED_PASSWORD },
    });
    expect(login.statusCode).toBe(200);
    // Passenger prefiksni kesgan holat ham himoyalangan
    const short = await app.inject({
      method: 'GET',
      url: '/v1/products',
      headers: { authorization: `Bearer ${await token(AGENT)}` },
    });
    expect(short.statusCode).toBe(402);
  });

  it('B109/B110: SMY litsenziyasi — uzaytirish, REACTIVATED, blok/ochish, summa', async () => {
    await setSub({ paidUntil: endOf('2027-03-01') });
    expect((await status()).state).toBe('SUSPENDED');
    const remote = await remoteOf({ paidUntil: endOf('2027-06-10') });
    expect(await license.applyRemote(remote)).toBe(true);
    expect(await license.applyRemote(remote)).toBe(false);
    license.invalidate();
    expect(await status()).toMatchObject({ state: 'ACTIVE' });
    expect((await license.snapshot(true)).signatureValid).toBe(true);
    expect((await events('EXTENDED')).length).toBeGreaterThan(0);
    expect((await events('REACTIVATED')).length).toBeGreaterThan(0);

    await license.applyRemote({ ...remote, manualLock: true, lockReason: 'Shartnoma to‘xtatildi' });
    license.invalidate();
    expect(await status()).toMatchObject({ state: 'SUSPENDED', reason: 'MANUAL_LOCK' });
    expect((await as(ADMIN, 'GET', '/license/payments')).statusCode).toBe(402);

    await license.applyRemote({ ...remote, monthlyFee: 2_000_000 });
    license.invalidate();
    expect((await status()).state).toBe('ACTIVE');
    expect((await events('UNLOCKED')).length).toBeGreaterThan(0);
    const [fee] = await db()
      .select()
      .from(s.subscriptionEvents)
      .where(eq(s.subscriptionEvents.type, 'FEE_CHANGED'))
      .orderBy(desc(s.subscriptionEvents.id))
      .limit(1);
    expect(fee?.meta).toMatchObject({ to: 2_000_000 });
  });

  it('imzo buzilsa (bazada qo‘lda) — SUSPENDED + TAMPER_DETECTED bir marta + VENDOR xabari', async () => {
    const sentBefore = notifier.sent.length;
    await db()
      .update(s.subscription)
      .set({ paidUntil: endOf('2030-01-01') }) // imzosiz "uzaytirish"
      .where(eq(s.subscription.id, 1));
    license.invalidate();
    for (let i = 0; i < 3; i++) {
      const res = await as(AGENT, 'GET', '/products');
      expect(res.statusCode).toBe(402);
      expect(apiErrorSchema.parse(res.json()).error.details).toEqual({ reason: 'TAMPER' });
    }
    const tamper = await events('TAMPER_DETECTED');
    expect(tamper).toHaveLength(1);
    expect(notifier.sent.length - sentBefore).toBe(1);
    const audits = await db()
      .select()
      .from(s.auditLogs)
      .where(eq(s.auditLogs.action, 'subscription.tamper_detected'));
    expect(audits.length).toBeGreaterThan(0);

    // SMY'dan kelgan imzoli litsenziya qatorni qayta imzolaydi — tizim tiklanadi.
    await license.applyRemote(await remoteOf({ paidUntil: endOf('2027-04-10') }));
    license.invalidate();
    expect((await as(AGENT, 'GET', '/products')).statusCode).toBe(200);
  });

  it('manual_lock ham imzolangan: bazada 0 ga o‘zgartirish — TAMPER', async () => {
    await setSub({ manualLock: true, lockReason: 'test' });
    await db().update(s.subscription).set({ manualLock: false }).where(eq(s.subscription.id, 1));
    license.invalidate();
    expect(await status()).toMatchObject({ state: 'SUSPENDED', reason: 'TAMPER' });
  });

  it('statistika: faqat sonlar (summalarsiz); salomatlik', async () => {
    const usage = vendorUsageSchema.parse(await vendorUsage(db(), clock));
    expect(usage.shops).toBe(5);
    expect(usage.agents).toBe(2);
    expect(usage.usersByRole).not.toHaveProperty('VENDOR');
    expect(usage.ordersByMonth).toHaveLength(6);
    expect(JSON.stringify(usage)).not.toMatch(/amount|total|balance|price/i);
    const health = vendorHealthSchema.parse(await vendorHealth(database));
    expect(health.db).toBe('ok');
    // Oxirgi migratsiya — jurnaldagi so'nggi yozuv (yangi bosqich qo'shganda test o'zgarmaydi).
    const journal = JSON.parse(
      readFileSync(new URL('../../../migrations/meta/_journal.json', import.meta.url), 'utf8'),
    ) as { entries: { tag: string }[] };
    expect(health.lastMigration).toBe(journal.entries.at(-1)?.tag);
    // B99: hosting resurslari — haqiqiy qiymatlar (disk, RAM, baza hajmi), zavod ma'lumoti yo'q.
    const sys = vendorSystemSchema.parse(
      await vendorSystem(database, { uploadDir: tmpdir(), backupDir: tmpdir(), diskLimitMb: null }),
    );
    expect(sys.memory.appBytes).toBeGreaterThan(0);
    expect(sys.memory.usedBytes).toBeGreaterThan(0);
    expect(sys.disk.source).not.toBe('unknown');
    expect(sys.storage.databaseBytes).toBeGreaterThan(0);
    expect(sys.cpu.cores).toBeGreaterThan(0);
    expect(JSON.stringify(sys)).not.toMatch(/amount|balance|price|shop/i);
  });

  it('kvitansiya PDF: ADMIN; boshqalar 403', async () => {
    const id = ulid();
    await license.mirrorPayments([
      {
        id,
        amount: 1_500_000,
        months: 1,
        method: 'CLICK',
        paidAt: '2027-03-10T07:00:00.000Z',
        periodFrom: '2027-03-11',
        periodTo: '2027-04-10',
        note: null,
        createdAt: '2027-03-10T07:00:00.000Z',
      },
    ]);
    const pdf = await as(ADMIN, 'GET', `/vendor/payments/${id}/receipt.pdf`);
    expect(pdf.statusCode, pdf.body).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await as(AGENT, 'GET', `/vendor/payments/${id}/receipt.pdf`)).statusCode).toBe(403);
    expect(
      (await as(ADMIN, 'GET', `/vendor/payments/${'0'.repeat(26)}/receipt.pdf`)).statusCode,
    ).toBe(404);
  });

  it('eslatmalar: 7/3/1 kun, GRACE, SUSPENDED — har biri bir marta', async () => {
    const recipients = await db()
      .select({ id: s.users.id })
      .from(s.users)
      .where(inArray(s.users.role, ['ADMIN', 'OWNER']));
    const count = async (type: string) =>
      (await db().select().from(s.notifications).where(eq(s.notifications.type, type))).length;

    await setSub({ paidUntil: endOf('2027-03-13') }); // 3 kun qoldi
    expect(await license.runReminders()).toEqual(['EXPIRING']);
    expect(await license.runReminders()).toEqual([]);
    expect(await count('subscription.expiring')).toBe(recipients.length);

    await setSub({ paidUntil: endOf('2027-03-14') }); // 4 kun — eslatma kuni emas
    expect(await license.runReminders()).toEqual([]);

    const vendorBefore = notifier.sent.length;
    await setSub({ paidUntil: endOf('2027-03-09') }); // kecha tugadi → GRACE
    expect(await license.runReminders()).toEqual(['GRACE']);
    expect(await license.runReminders()).toEqual([]);
    expect(notifier.sent.length - vendorBefore).toBe(1);

    await setSub({ paidUntil: endOf('2027-03-01') }); // → SUSPENDED
    expect(await license.runReminders()).toEqual(['SUSPENDED']);
    expect(await license.runReminders()).toEqual([]);
  });

  it('obuna qatori o‘chirilsa (oldin obuna bo‘lgan) — SUSPENDED/TAMPER, qayta yaratilmaydi', async () => {
    const removed = await remoteOf({});
    await db().delete(s.subscription).where(eq(s.subscription.id, SUBSCRIPTION_ROW_ID));
    license.invalidate();
    const res = await as(AGENT, 'GET', '/products');
    expect(res.statusCode).toBe(402);
    expect(await db().select().from(s.subscription)).toHaveLength(0);
    // SMY litsenziyasi qatorni qayta yaratadi
    await license.applyRemote({ ...removed, paidUntil: endOf('2027-04-10') });
    license.invalidate();
    expect((await as(AGENT, 'GET', '/products')).statusCode).toBe(200);
    expect(tashkentDate((await license.snapshot(true)).row?.paidUntil ?? new Date(0))).toEqual(
      addDays({ y: 2027, m: 4, d: 10 }, 0),
    );
  });

  it('kesh: 60 s ichida bazadagi o‘zgarish ko‘rinmaydi (invalidate qilinmasa)', async () => {
    const cached = new LicenseService(database, DEV_LICENSE_SECRET, { now: () => clock });
    expect((await cached.snapshot()).status.state).toBe('ACTIVE');
    await setSub({ manualLock: true });
    expect((await cached.snapshot()).status.state).toBe('ACTIVE');
    expect((await cached.snapshot(true)).status.state).toBe('SUSPENDED');
  });

  it('B50: "Ilova haqida" — hamma o‘qiydi; B110: faqat SMY Control yozadi', async () => {
    await database.db.delete(s.settings).where(eq(s.settings.key, 'app_about'));
    const empty = appAboutSchema.parse((await as(AGENT, 'GET', '/about')).json());
    expect(empty).toEqual({ title: null, text: null, telegram: null, updatedAt: null });
    const body = { title: 'MOCK sarlavha', text: 'MOCK matn', telegram: '@MOCK_bot1' };
    expect((await as(ADMIN, 'PUT', '/vendor/about', body)).statusCode).toBe(404);
    await database.db.insert(s.settings).values({
      key: 'app_about',
      value: { ...body, telegram: 'MOCK_bot1', updatedAt: '2027-03-10T07:00:00.000Z' },
    });
    const got = appAboutSchema.parse((await as(WAREHOUSE, 'GET', '/about')).json());
    expect(got).toMatchObject({ title: 'MOCK sarlavha', text: 'MOCK matn', telegram: 'MOCK_bot1' });
  });
});
