import bcrypt from 'bcryptjs';
import type { FastifyInstance } from 'fastify';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app';
import { loadEnv } from '../config';
import { createDatabase, type Database } from '../db/client';
import { runMigrations } from '../db/migrate';
import * as s from '../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../db/seed';
import { SEED_STAFF } from '../db/seed-data';
import { ulid } from '../lib/ulid';

/**
 * B20 xavfsizlik: HAR BIR endpoint × HAR BIR rol.
 *
 * Kutilgan jadval quyida qo'lda yozilgan. Yangi endpoint qo'shilsa-yu, bu yerga
 * yozilmasa — test qizil bo'ladi: ruxsat har doim ongli qaror bo'lishi shart.
 *
 * Harflar: A=ADMIN M=MANAGER W=WAREHOUSE C=COURIER X=ACCOUNTANT O=OWNER G=AGENT V=VENDOR.
 * PUBLIC — tokensiz ochiq (sababi PUBLIC_REASON da).
 */
const PUBLIC = 'PUBLIC';
const PUBLIC_REASON: Record<string, string> = {
  'GET /health': 'monitoring',
  'POST /auth/login': 'kirish',
  'POST /auth/device/start': 'B25: kirishdan oldingi qurilma tokeni (rate-limit)',
  'POST /auth/device/status': 'B25: faqat o‘z qurilma tokeni bilan',
  'POST /auth/device/unlock': 'B25: maxfiy kod (qurilma + IP bo‘yicha blok)',
  'POST /auth/device/appeal': 'B25: faqat bloklangan qurilma tokeni bilan',
  'GET /public/receipts/:code': 'chek havolasi — faqat bitta chek, taxmin qilib bo‘lmaydigan kod',
  'GET /public/receipts/:code/tracking': 'chek havolasidagi kuryer xaritasi',
  'GET /files/products/:name': '<img> uchun, nom ULID — taxmin qilib bo‘lmaydi',
  'GET /files/shops/:name': '<img> uchun, nom ULID',
  'GET /files/packed/:name': '<img> uchun, nom ULID',
  'GET /files/avatars/:name': '<img> uchun, nom ULID',
  'POST /auth/password/forgot':
    'B61: parolni unutdim — javob doim bir xil, IP/pochta cheklovi, xat faqat pochta egasiga',
  'POST /auth/password/reset': 'B61: faqat pochtadagi bir martalik token bilan (30 daq)',
  'POST /auth/passkey/login/options':
    'B98: Face ID — faqat tasodifiy challenge va imzolangan chipta (rate-limit)',
  'POST /auth/passkey/login/verify':
    'B98: Face ID — WebAuthn imzosi tekshiriladi, faqat VENDOR, challenge bir martalik',
  'POST /cron/tick': 'CRON_KEY bilan himoyalangan (yo‘q bo‘lsa 404)',
  'GET /cron/tick': 'CRON_KEY bilan himoyalangan (yo‘q bo‘lsa 404)',
};
/** Token bilan sinab bo'lmaydiganlar (sessiyani buzadi) — alohida testlarda. */
const SKIP = new Set(['POST /auth/logout', 'POST /auth/change-password']);

const EXPECTED: Record<string, string> = {
  'GET /health': PUBLIC,
  'POST /auth/login': PUBLIC,
  'POST /auth/device/start': PUBLIC,
  'POST /auth/device/status': PUBLIC,
  'POST /auth/device/unlock': PUBLIC,
  'POST /auth/device/appeal': PUBLIC,
  'POST /auth/password/forgot': PUBLIC,
  'POST /auth/password/reset': PUBLIC,
  'POST /auth/passkey/login/options': PUBLIC,
  'POST /auth/passkey/login/verify': PUBLIC,
  'POST /auth/passkey/register/options': 'V',
  'POST /auth/passkey/register/verify': 'V',
  'GET /auth/passkeys': 'V',
  'DELETE /auth/passkeys/:id': 'V',
  'POST /auth/me/avatar': 'AMXO',
  'DELETE /auth/me/avatar': 'AMXO',
  'POST /admin/users/:id/access-code': 'A',
  'GET /admin/devices': 'A',
  'POST /admin/devices/:id/unblock': 'A',
  'POST /admin/devices/:id/revoke': 'A',
  // Bearer emas, refresh cookie bilan ishlaydi — hech bir rol tokeni yetmaydi.
  'POST /auth/refresh': '',
  'GET /auth/me': 'VAMWCXOG',
  'PATCH /auth/me': 'VAMWCXOG',
  'GET /license/status': 'VAMWCXOG',
  'GET /license/payments': 'AO',
  'GET /about': 'AMWCXOGV',
  'PUT /vendor/about': 'V',
  'GET /vendor/subscription': 'V',
  'POST /vendor/subscription/extend': 'V',
  'PATCH /vendor/subscription': 'V',
  'POST /vendor/subscription/lock': 'V',
  'PUT /vendor/subscription/nav': 'V',
  'POST /vendor/subscription/unlock': 'V',
  'GET /vendor/payments': 'V',
  'GET /vendor/usage': 'V',
  'GET /vendor/region': 'V',
  'PUT /vendor/region': 'V',
  'GET /vendor/setup-controls': 'V',
  'PUT /vendor/setup-controls': 'V',
  'POST /vendor/setup-controls/key': 'V',
  'GET /admin/setup-controls': 'A',
  'GET /vendor/health': 'V',
  'GET /vendor/system': 'V',
  'GET /vendor/payments/:id/receipt.pdf': 'VA',
  'GET /categories': 'AMWCXOG',
  'GET /products': 'AMWCXOG',
  'GET /products/:id': 'AMWCXOG',
  'GET /files/products/:name': PUBLIC,
  'POST /admin/product-images': 'AM',
  'GET /admin/products': 'AMO',
  'GET /admin/products/:id': 'AMO',
  'POST /admin/categories': 'AM',
  'POST /admin/products': 'AM',
  'PATCH /admin/products/:id': 'AM',
  'DELETE /admin/products/:id': 'AM',
  'GET /admin/price-lists': 'AMO',
  'POST /admin/price-lists': 'AM',
  'PATCH /admin/price-lists/:id': 'AM',
  'GET /admin/price-lists/:id/items': 'AMO',
  'PUT /admin/price-lists/:id/items': 'AM',
  'GET /geo/reverse': 'AMG',
  'GET /geo/suggest': 'AMG',
  'GET /admin/geo/usage': 'AMO',
  'GET /shops': 'AMXOG',
  'GET /shops/sync': 'AMXOG',
  'GET /shops/:id': 'AMXOG',
  'POST /shops': 'AMG',
  'PATCH /shops/:id': 'AMG',
  'GET /files/shops/:name': PUBLIC,
  'POST /shop-photos': 'AMG',
  'POST /orders': 'AMG',
  'POST /orders/ledger': 'G',
  'GET /orders/failed': 'AMWG',
  'POST /orders/:id/reschedule': 'AMG',
  'GET /agent/cash': 'G',
  'GET /orders/:id': 'AMWCXOG',
  'PATCH /orders/:id': 'AMG',
  'POST /orders/:id/transition': 'AMWCG',
  'POST /orders/:id/force-status': 'A',
  'GET /admin/orders': 'AMO',
  'GET /admin/orders/:id': 'AMO',
  'PATCH /admin/orders/:id/note': 'AM',
  'GET /agent/config': 'AMG',
  'GET /agent/home': 'G',
  'GET /agent/orders': 'G',
  'GET /agent/stats': 'G',
  'GET /shops/:id/frequent-products': 'AMG',
  'GET /sync': 'G',
  'POST /orders/:id/receipts': 'AMCG',
  'GET /orders/:id/receipts': 'AMWCXOG',
  'GET /documents/manifest': 'AMWCXOG',
  'POST /receipts/:id/printed': 'AMCG',
  'GET /public/receipts/:code': PUBLIC,
  'GET /admin/settings/receipts': 'AMO',
  'PATCH /admin/settings/receipts': 'A',
  'GET /admin/settings/orders': 'AMO',
  'GET /admin/import/:kind/template.xlsx': 'A',
  'POST /admin/import/:kind': 'A',
  'GET /admin/mock-data': 'A',
  'POST /admin/mock-data/purge': 'A',
  'GET /admin/data-reset': 'A',
  'POST /admin/data-reset': 'A',
  'GET /admin/backups': 'A',
  'POST /admin/backups': 'A',
  'GET /admin/backups/:name': 'A',
  'POST /admin/backups/:name/restore': 'A',
  'POST /admin/backups/upload': 'A',
  'PUT /admin/settings/orders': 'A',
  'GET /admin/settings/bonus': 'AMO',
  'PUT /admin/settings/bonus': 'A',
  'GET /admin/settings/schedule': 'AMO',
  'PUT /admin/settings/schedule': 'A',
  'GET /admin/settings/discount': 'AMO',
  'PUT /admin/settings/discount': 'A',
  'GET /warehouse/queue': 'AMWO',
  'GET /warehouse/orders/:id': 'AMWO',
  'GET /warehouse/sent': 'AMWO',
  'POST /warehouse/shortage-reports': 'AMW',
  'GET /warehouse/shortage-reports': 'AMWO',
  'POST /warehouse/shortage-reports/:id/seen': 'AM',
  'GET /warehouse/pick-list': 'AMWO',
  'GET /warehouse/couriers': 'AMW',
  'GET /orders/:id/invoice.pdf': 'AMWCXOG',
  'GET /invoices': 'AMWCXOG',
  'GET /invoices/register': 'AMXO',
  'GET /bonuses': 'AMXOG',
  'GET /orders/:id/bonus-invoice.pdf': 'AMWCXOG',
  'GET /analytics': 'AMXOG',
  'GET /stock': 'AMWO',
  'GET /stock/movements': 'AMWO',
  'POST /stock/movements': 'AW',
  'GET /admin/settings/requisites': 'AMO',
  'PUT /admin/settings/requisites': 'A',
  'GET /files/packed/:name': PUBLIC,
  'POST /warehouse/packed-photos': 'W',
  'GET /admin/dispatch': 'AMO',
  'GET /admin/couriers': 'AMO',
  'POST /admin/dispatch/assign': 'AMW',
  'POST /orders/:id/assign': 'AMW',
  'GET /staff/directory': 'AMWCXOG',
  'GET /chat/threads': 'AMWCXOG',
  'GET /chat/messages': 'AMWCXOG',
  'POST /chat/messages': 'AMWCXOG',
  'POST /chat/read': 'AMWCXOG',
  'GET /debts': 'AMWXOG',
  'GET /debts/:shopId': 'AMWXOG',
  'POST /debts/:shopId/pay': 'AMWXG',
  'POST /debts/:shopId/extend': 'AMWXG',
  'GET /admin/users': 'A',
  'POST /admin/users': 'A',
  'PATCH /admin/users/:id': 'A',
  'POST /admin/users/:id/password': 'A',
  'DELETE /admin/users/:id': 'A',
  'DELETE /admin/users/:id/avatar': 'A',
  'GET /files/avatars/:name': PUBLIC,
  'POST /admin/users/:id/avatar': 'A',
  'GET /courier/orders': 'C',
  'GET /courier/orders/:id': 'C',
  'GET /courier/cash': 'C',
  'GET /courier/history': 'C',
  'PATCH /courier/status': 'C',
  'POST /courier/location': 'C',
  'POST /admin/trips/:id/handover': 'AMX',
  'GET /files/proofs/:name': 'AMWCXOG',
  'GET /files/signatures/:name': 'AMWCXOG',
  'POST /courier/proof-photos': 'C',
  'POST /courier/signatures': 'C',
  'GET /admin/tracking/live': 'AMO',
  'GET /admin/tracking/:id/trail': 'AMO',
  'GET /admin/tracking/report': 'AMO',
  'GET /orders/:id/tracking': 'AMWOG',
  'GET /public/receipts/:code/tracking': PUBLIC,
  'GET /admin/finance/overview': 'AXO',
  'GET /admin/finance/profit': 'AXO',
  'GET /admin/finance/settings': 'AMXO',
  'PUT /admin/finance/settings': 'AX',
  'GET /admin/finance/reports/:kind': 'AXO',
  'GET /admin/payments': 'AMXO',
  'POST /admin/payments': 'AMX',
  'POST /admin/payments/:id/reverse': 'AX',
  'GET /admin/payments/:id/receipt.pdf': 'AMXO',
  'GET /admin/shops/:id/debt': 'AMXO',
  'GET /admin/shops/:id/reconciliation': 'AMXO',
  'GET /admin/debtors': 'AMXO',
  'PATCH /admin/debtors/:shopId': 'AX',
  'POST /admin/debtors/:shopId/remind': 'AMX',
  'GET /admin/cash-accounts': 'AMXO',
  'POST /admin/cash-accounts': 'AX',
  'PATCH /admin/cash-accounts/:id': 'AX',
  'GET /admin/cash-movements': 'AXO',
  'POST /admin/cash-transfers': 'AX',
  'GET /admin/courier-cash': 'AMXO',
  'GET /admin/staff-cash': 'AMXO',
  'GET /admin/staff-debts': 'AMXO',
  'POST /admin/staff-cash/:userId/handover': 'AMX',
  'POST /admin/staff-debts/:userId/pay': 'AMX',
  'GET /admin/cash-closings': 'AXO',
  'GET /admin/cash-closings/preview': 'AXO',
  'POST /admin/cash-closings': 'AX',
  'GET /admin/cash-closings/:id/report.pdf': 'AXO',
  'GET /admin/expense-categories': 'AXO',
  'POST /admin/expense-categories': 'AX',
  'PATCH /admin/expense-categories/:id': 'AX',
  'GET /admin/expenses': 'AXO',
  'POST /admin/expenses': 'AX',
  'POST /admin/expenses/:id/cancel': 'AX',
  'GET /files/expenses/:name': 'AXO',
  'GET /shops/:id/finance': 'AMXOG',
  'GET /shops/:id/reconciliation.pdf': 'AMXOG',
  'POST /admin/expenses/receipt': 'AX',
  'GET /admin/dashboard': 'AMXO',
  'GET /admin/activity/summary': 'AMXO',
  'GET /admin/activity/users/:id': 'AMXO',
  'GET /admin/activity/feed': 'AMXO',
  'GET /admin/activity/ranking': 'AMXO',
  'GET /admin/activity/export': 'AMXO',
  'GET /admin/shops/map': 'AMXO',
  'GET /admin/shops/map/export': 'AMXO',
  'GET /admin/map/orders': 'AMXO',
  'GET /admin/reports/:kind': 'AMXO',
  'GET /admin/shops': 'AMXO',
  'GET /admin/shops/requests': 'AMXO',
  'POST /admin/shops/requests/:id': 'AM',
  'GET /admin/shops/:id': 'AMXO',
  'PATCH /admin/shops/:id': 'AM',
  'DELETE /admin/shops/:id': 'AM',
  'GET /admin/agents': 'AMXO',
  'GET /admin/audit': 'AO',
  'GET /notifications': 'VAMWCXOG',
  'POST /notifications/read': 'VAMWCXOG',
  'GET /push/config': 'VAMWCXOG',
  'POST /push/subscribe': 'VAMWCXOG',
  'DELETE /push/subscribe': 'VAMWCXOG',
  'GET /admin/mail': 'A',
  'PUT /admin/mail': 'A',
  'DELETE /admin/mail': 'A',
  'POST /admin/mail/test': 'A',
  'GET /admin/telegram': 'A',
  'PUT /admin/telegram/token': 'A',
  'DELETE /admin/telegram/token': 'A',
  'POST /admin/telegram/test': 'A',
  'POST /admin/telegram/group-code': 'A',
  'DELETE /admin/telegram/chats/:id': 'A',
  'GET /admin/telegram/routes': 'A',
  'PUT /admin/telegram/routes': 'A',
  'GET /admin/telegram/keys': 'A',
  'POST /admin/telegram/keys/:role': 'A',
  'GET /admin/telegram/users': 'A',
  'DELETE /admin/telegram/users/:id': 'A',
  'GET /admin/telegram/personal-routes': 'A',
  'PUT /admin/telegram/personal-routes': 'A',
  'POST /admin/telegram/purge': 'A',
  'GET /me/telegram': 'VAMWCXOG',
  'POST /me/telegram/link': 'VAMWCXOG',
  'DELETE /me/telegram': 'VAMWCXOG',
  // Telegram o'z maxfiy sarlavhasi bilan keladi — rol tokeni yetmaydi.
  'POST /telegram/webhook': '',
  'POST /cron/tick': PUBLIC,
  'GET /cron/tick': PUBLIC,
};

const ROLE_OF: Record<string, string> = {
  A: 'ADMIN',
  M: 'MANAGER',
  W: 'WAREHOUSE',
  C: 'COURIER',
  X: 'ACCOUNTANT',
  O: 'OWNER',
  G: 'AGENT',
  V: 'VENDOR',
};
const FAKE_ID = '01ZZZZZZZZZZZZZZZZZZZZZZZZ';
const VENDOR_PHONE = '+998917111911';
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Xavfsizlik: endpoint × rol (B20, MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  const routes: { method: string; url: string }[] = [];
  const tokens = new Map<string, string>();

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    await database.db.insert(s.users).values({
      publicId: ulid(),
      phone: VENDOR_PHONE,
      passwordHash: await bcrypt.hash(DEFAULT_SEED_PASSWORD, 4),
      fullName: 'MOCK SMY',
      role: 'VENDOR',
    });
    app = await buildApp({
      // B94: zaxira endpointlari haqiqiy baza manzili va vaqtinchalik papka bilan.
      env: loadEnv({
        NODE_ENV: 'test',
        RATE_LIMIT_MAX: '1000000',
        DATABASE_URL: url,
        BACKUP_DIR: mkdtempSync(join(tmpdir(), 'barff-sec-backups-')),
        UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-sec-uploads-')),
      }),
      database,
      logger: false,
      onRoute: (r) => {
        for (const m of [r.method].flat()) {
          if (m === 'HEAD' || m === 'OPTIONS' || r.url.startsWith('/api/docs')) continue;
          routes.push({ method: m, url: r.url });
        }
      },
    });
    await app.ready();
    const phones: Record<string, string> = { VENDOR: VENDOR_PHONE };
    for (const u of SEED_STAFF) if (!(u.role in phones)) phones[u.role] = u.phone;
    for (const [role, phone] of Object.entries(phones)) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { phone, password: DEFAULT_SEED_PASSWORD },
      });
      expect(res.statusCode, `${role}: ${res.body}`).toBe(200);
      tokens.set(role, res.json<{ accessToken: string }>().accessToken);
    }
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  const key = (r: { method: string; url: string }) => `${r.method} ${r.url.replace('/api/v1', '')}`;
  const call = (r: { method: string; url: string }, token?: string) =>
    app.inject({
      method: r.method as 'GET',
      url: r.url.replace(/:[a-zA-Z]+/g, FAKE_ID).replace('*', 'x'),
      headers: token ? { authorization: `Bearer ${token}` } : {},
      ...(r.method === 'GET' || r.method === 'DELETE' ? {} : { payload: {} }),
    });

  it('har bir endpoint jadvalda bor (yangi endpoint — ongli qaror)', () => {
    expect(routes.length).toBeGreaterThan(150);
    const missing = routes.map(key).filter((k) => !(k in EXPECTED) && !SKIP.has(k));
    expect(missing).toEqual([]);
    const stale = Object.keys(EXPECTED).filter((k) => !routes.some((r) => key(r) === k));
    expect(stale).toEqual([]);
    for (const [k, v] of Object.entries(EXPECTED)) {
      if (v === PUBLIC) expect(PUBLIC_REASON[k], k).toBeTruthy();
    }
  });

  it('tokensiz: ochiqlardan boshqa hamma joy 401', async () => {
    const wrong: string[] = [];
    for (const r of routes) {
      const k = key(r);
      if (SKIP.has(k) || EXPECTED[k] === PUBLIC) continue;
      const res = await call(r);
      if (res.statusCode !== 401) wrong.push(`${k} → ${res.statusCode}`);
    }
    expect(wrong).toEqual([]);
  }, 60_000);

  it('soxta token — 401', async () => {
    const res = await call({ method: 'GET', url: '/api/v1/auth/me' }, 'xx.yy.zz');
    expect(res.statusCode).toBe(401);
  });

  it('har bir rol faqat ruxsat etilgan joyga kiradi; hech qayerda 5xx yo‘q', async () => {
    const wrong: string[] = [];
    for (const r of routes) {
      const k = key(r);
      if (SKIP.has(k)) continue;
      const exp = EXPECTED[k] ?? '';
      for (const [letter, role] of Object.entries(ROLE_OF)) {
        const res = await call(r, tokens.get(role));
        if (res.statusCode >= 500) {
          wrong.push(`${k} ${role} → ${res.statusCode}`);
          continue;
        }
        const denied = res.statusCode === 401 || res.statusCode === 403;
        const allowed = exp === PUBLIC || exp.includes(letter);
        if (allowed === denied)
          wrong.push(
            `${k} ${role} → ${res.statusCode} (kutilgan: ${allowed ? 'ruxsat' : 'taqiq'})`,
          );
      }
    }
    expect(wrong).toEqual([]);
  }, 180_000);

  it('VENDOR (SMY) zavod ma’lumotlarini ko‘rmaydi', () => {
    const own =
      /^(GET|POST|PATCH|PUT|DELETE) \/(auth|license\/status|about|vendor|notifications|push|me\/telegram|health)/;
    const leaks = Object.entries(EXPECTED)
      .filter(([k, v]) => v !== PUBLIC && v.includes('V') && !own.test(k))
      .map(([k]) => k);
    expect(leaks).toEqual([]);
  });

  it('kuryer bo‘limi faqat kuryerga; moliya, foydalanuvchilar, audit — agent/ombor/kuryerga yopiq', () => {
    for (const [k, v] of Object.entries(EXPECTED)) {
      if (k.includes(' /courier/')) expect(v, k).toBe('C');
      if (/ \/admin\/(finance|payments|users|audit|cash|expense|telegram)/.test(k)) {
        expect(v, k).not.toMatch(/[GWCV]/);
      }
    }
  });
});
