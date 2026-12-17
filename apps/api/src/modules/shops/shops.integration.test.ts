import {
  apiErrorSchema,
  authTokenResponseSchema,
  geoReverseResponseSchema,
  geoSuggestResponseSchema,
  geoUsageSchema,
  shopDuplicateDetailsSchema,
  shopListSchema,
  shopPatchResponseSchema,
  shopSchema,
  shopSyncSchema,
  type ShopCreate,
} from '@barff/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_SHOPS, SEED_STAFF } from '../../db/seed-data';
import { ulid } from '../../lib/ulid';
import { GeoService } from '../geo/service';

const url = process.env.TEST_DATABASE_URL;
const phone = (key: string) => SEED_STAFF.find((u) => u.key === key)?.phone ?? '';
const AGENT1 = phone('agent1');
const AGENT2 = phone('agent2');
const ADMIN = SEED_STAFF.find((u) => u.role === 'ADMIN')?.phone ?? '';
const WAREHOUSE = SEED_STAFF.find((u) => u.role === 'WAREHOUSE')?.phone ?? '';

const WEBP = readFileSync(
  resolve(import.meta.dirname, '../../../../../assets/products/granat/granat-350-front-200.webp'),
);

/** Yandex Geocoder javobi namunasi (lang=ru_RU). */
function yandexResponse(
  items: { lat: number; lng: number; precision: string; components: [string, string][] }[],
) {
  return {
    response: {
      GeoObjectCollection: {
        featureMember: items.map((it) => ({
          GeoObject: {
            name: it.components.at(-1)?.[1] ?? '',
            description: 'Узбекистан',
            Point: { pos: `${String(it.lng)} ${String(it.lat)}` },
            metaDataProperty: {
              GeocoderMetaData: {
                precision: it.precision,
                text: '',
                Address: {
                  Components: [['country', 'Узбекистан'], ...it.components].map(([kind, name]) => ({
                    kind,
                    name,
                  })),
                },
              },
            },
          },
        })),
      },
    },
  };
}

const DENOV_HOUSE: [string, string][] = [
  ['province', 'Сурхандарьинская область'],
  ['area', 'Денауский район'],
  ['locality', 'Денау'],
  ['street', 'улица Амира Темура'],
  ['house', '11'],
];

describe.skipIf(!url)('Magazinlar va geo API (MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
  const tokens = new Map<string, string>();
  const yandexCalls: URL[] = [];
  let yandexFails = false;
  let now = new Date('2026-12-09T06:00:00Z');

  const token = async (p: string) => {
    const cached = tokens.get(p);
    if (cached) return cached;
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { phone: p, password: DEFAULT_SEED_PASSWORD },
    });
    expect(res.statusCode, res.body).toBe(200);
    const t = authTokenResponseSchema.parse(res.json()).accessToken;
    tokens.set(p, t);
    return t;
  };

  const as = async (p: string, method: 'GET' | 'POST' | 'PATCH', path: string, payload?: unknown) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${await token(p)}` },
      ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
    });

  const fakeFetch: typeof fetch = (input) => {
    const u = new URL(input instanceof Request ? input.url : String(input));
    yandexCalls.push(u);
    if (yandexFails) return Promise.resolve(new Response('fail', { status: 500 }));
    const geocode = u.searchParams.get('geocode') ?? '';
    const body = /^[\d.]+,[\d.]+$/.test(geocode)
      ? yandexResponse([
          { lat: 38.2672, lng: 67.8987, precision: 'exact', components: DENOV_HOUSE },
        ])
      : yandexResponse([
          { lat: 38.2672, lng: 67.8987, precision: 'exact', components: DENOV_HOUSE },
          {
            lat: 37.2249,
            lng: 67.2791,
            precision: 'street',
            components: [
              ['province', 'Сурхандарьинская область'],
              ['locality', 'Термез'],
              ['street', 'улица Амира Темура'],
            ],
          },
        ]);
    return Promise.resolve(
      new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }),
    );
  };

  const newShop = (over: Partial<ShopCreate> = {}): ShopCreate => ({
    name: 'Yangi Baraka',
    ownerFullName: 'Alisher Karimov',
    ownerPhone: '+998931112233',
    addressText: "Denov, Amir Temur ko'chasi, 40-uy",
    addressComponents: DENOV_HOUSE.map(([kind, name]) => ({ kind, name })),
    lat: 38.2801,
    lng: 67.9102,
    geoPrecision: 'exact',
    ...over,
  });

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    const appDb = createDatabase(url ?? '');
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test', UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'barff-shops-')) }),
      database: appDb,
      geo: new GeoService(appDb.db, {
        apiKey: 'test-geocoder-key',
        dailyLimit: 5,
        fetch: fakeFetch,
        now: () => now,
      }),
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  beforeEach(() => {
    yandexCalls.length = 0;
    yandexFails = false;
  });

  /* ---------------------------------------------------------------- geo */

  describe('geo proksi', () => {
    it('teskari geokodlash: o‘zbekcha manzil, kalit brauzerga chiqmaydi, keshlanadi', async () => {
      const res = await as(AGENT1, 'GET', '/geo/reverse?lat=38.26721&lng=67.89871');
      expect(res.statusCode, res.body).toBe(200);
      const r = geoReverseResponseSchema.parse(res.json());
      expect(r.available).toBe(true);
      expect(r.address?.text).toBe("Denov, Amir Temur ko'chasi, 11-uy");
      expect(r.precision).toBe('exact');
      expect(res.body).not.toContain('test-geocoder-key');
      expect(yandexCalls).toHaveLength(1);
      expect(yandexCalls[0]?.searchParams.get('lang')).toBe('ru_RU');
      expect(yandexCalls[0]?.searchParams.get('kind')).toBe('house');

      // ~10 m ichida — keshdan, Yandex'ga so'rov yo'q.
      const again = await as(AGENT1, 'GET', '/geo/reverse?lat=38.26722&lng=67.89872');
      expect(geoReverseResponseSchema.parse(again.json()).address?.text).toBe(
        "Denov, Amir Temur ko'chasi, 11-uy",
      );
      expect(yandexCalls).toHaveLength(1);
    });

    it('qidiruv: takliflar koordinata bilan; 3 belgidan kam — 400', async () => {
      const res = await as(
        AGENT1,
        'GET',
        `/geo/suggest?q=${encodeURIComponent('Amir Temur 11')}&lat=38.27&lng=67.9`,
      );
      const r = geoSuggestResponseSchema.parse(res.json());
      expect(r.items.map((i) => i.title)).toEqual([
        "Denov, Amir Temur ko'chasi, 11-uy",
        "Termiz, Amir Temur ko'chasi",
      ]);
      expect(yandexCalls[0]?.searchParams.get('ll')).toBe('67.90000,38.27000');
      expect((await as(AGENT1, 'GET', '/geo/suggest?q=Am')).statusCode).toBe(400);
    });

    it('Yandex xatosi — available:false (keshlanmaydi), kalit yo‘q — unconfigured', async () => {
      yandexFails = true;
      const r = geoReverseResponseSchema.parse(
        (await as(AGENT1, 'GET', '/geo/reverse?lat=38.3&lng=67.95')).json(),
      );
      expect(r).toMatchObject({ available: false, reason: 'error' });
      yandexFails = false;
      const ok = geoReverseResponseSchema.parse(
        (await as(AGENT1, 'GET', '/geo/reverse?lat=38.3&lng=67.95')).json(),
      );
      expect(ok.available).toBe(true);

      const noKey = new GeoService(database.db, { apiKey: undefined, dailyLimit: 100 });
      expect(await noKey.reverse(38, 67)).toMatchObject({
        available: false,
        reason: 'unconfigured',
      });

      // Kalit yo'q → OSM Nominatim zaxirasi (#132).
      const osmFetch: typeof fetch = (input) => {
        const u = new URL(input instanceof Request ? input.url : String(input));
        expect(u.pathname).toBe('/reverse');
        return Promise.resolve(
          Response.json({
            lat: '38.2701',
            lon: '67.8901',
            display_name: 'Денау',
            address: {
              house_number: '5',
              road: 'улица Навои',
              town: 'Денау',
              county: 'Денауский район',
              state: 'Сурхандарьинская область',
            },
          }),
        );
      };
      const osm = new GeoService(database.db, {
        apiKey: undefined,
        dailyLimit: 100,
        fetch: osmFetch,
        fallback: { baseUrl: 'https://osm.test', userAgent: 'test' },
      });
      const viaOsm = await osm.reverse(38.2701, 67.8901);
      expect(viaOsm.available).toBe(true);
      expect(viaOsm.precision).toBe('exact');
      expect(viaOsm.address?.text).toMatch(/Navoiy|Navoi/);
      expect(viaOsm.address?.district).toMatch(/Denov/);
    });

    it('kunlik limit: 80% da adminga bildirishnoma (bir marta), 100% da qo‘lda rejim', async () => {
      // Limit 5: oldingi testlarda 3 ta so'rov sarflangan (reverse, suggest, muvaffaqiyatsiz+muvaffaqiyatli = 4).
      const before = geoUsageSchema.parse((await as(ADMIN, 'GET', '/admin/geo/usage')).json());
      expect(before.limit).toBe(5);
      for (let i = before.used; i < 5; i++) {
        const r = geoReverseResponseSchema.parse(
          (await as(AGENT1, 'GET', `/geo/reverse?lat=${String(38.4 + i / 10)}&lng=67.9`)).json(),
        );
        expect(r.available).toBe(true);
      }
      const over = geoReverseResponseSchema.parse(
        (await as(AGENT1, 'GET', '/geo/reverse?lat=39.5&lng=67.9')).json(),
      );
      expect(over).toMatchObject({ available: false, reason: 'limit' });
      // Keshdagi joy limitdan keyin ham ishlaydi.
      const cached = geoReverseResponseSchema.parse(
        (await as(AGENT1, 'GET', '/geo/reverse?lat=38.26721&lng=67.89871')).json(),
      );
      expect(cached.available).toBe(true);

      const warnings = await database.db
        .select()
        .from(s.notifications)
        .where(eq(s.notifications.type, 'GEO_LIMIT_WARNING'));
      expect(warnings.length).toBeGreaterThan(0);
      const perUser = new Set(warnings.map((w) => w.userId));
      expect(perUser.size).toBe(warnings.length);

      // Ertasi kuni (Toshkent) — hisoblagich yangidan.
      now = new Date('2026-12-10T06:00:00Z');
      const next = geoReverseResponseSchema.parse(
        (await as(AGENT1, 'GET', '/geo/reverse?lat=39.6&lng=67.9')).json(),
      );
      expect(next.available).toBe(true);
    });

    it('ruxsat: ombor geokoder va magazinlarni ishlata olmaydi', async () => {
      expect((await as(WAREHOUSE, 'GET', '/geo/reverse?lat=38&lng=67')).statusCode).toBe(403);
      expect((await as(WAREHOUSE, 'GET', '/shops')).statusCode).toBe(403);
      expect((await as(AGENT1, 'GET', '/admin/geo/usage')).statusCode).toBe(403);
    });
  });

  /* ---------------------------------------------------------------- ro'yxat */

  describe("ro'yxat va filtrlar", () => {
    it('diler barcha magazinlarni ko‘radi; yaqinlik bo‘yicha tartib va masofa', async () => {
      const res = await as(AGENT2, 'GET', '/shops?near=38.2672,67.8981');
      expect(res.statusCode, res.body).toBe(200);
      const list = shopListSchema.parse(res.json());
      expect(list.total).toBe(SEED_SHOPS.length);
      expect(list.items[0]?.name).toBe('MOCK Mehrob market');
      expect(list.items[0]?.distanceM).toBe(0);
      expect(list.items[0]?.isMine).toBe(false);
      const dists = list.items.map((i) => i.distanceM ?? Infinity);
      expect([...dists].sort((a, b) => a - b)).toEqual(dists);
    });

    it('"Mening" filtri, qidiruv (nom va telefon raqami)', async () => {
      const mine = shopListSchema.parse((await as(AGENT2, 'GET', '/shops?mine=1')).json());
      expect(mine.items.map((i) => i.name).sort()).toEqual([
        'MOCK Oila supermarket',
        'MOCK Termiz Market',
      ]);
      expect(mine.items.every((i) => i.isMine && i.canEdit)).toBe(true);

      const byName = shopListSchema.parse((await as(AGENT1, 'GET', '/shops?q=baraka')).json());
      expect(byName.items.map((i) => i.name)).toEqual(["MOCK Baraka do'koni"]);
      const byPhone = shopListSchema.parse((await as(AGENT1, 'GET', '/shops?q=000024')).json());
      expect(byPhone.items.map((i) => i.name)).toEqual(['MOCK Termiz Market']);
      // LIKE belgilari qochiriladi.
      expect(shopListSchema.parse((await as(AGENT1, 'GET', '/shops?q=%25')).json()).total).toBe(0);
    });

    it('qarzi bor va uzoq vaqt buyurtma bermagan filtrlari; bloklangan diler ko‘rmaydi', async () => {
      const [termiz] = await database.db
        .select()
        .from(s.shops)
        .where(eq(s.shops.name, 'MOCK Termiz Market'));
      await database.db
        .update(s.shops)
        .set({ balance: -2_300_000, lastOrderAt: new Date() })
        .where(eq(s.shops.id, termiz?.id ?? 0));
      const debt = shopListSchema.parse((await as(AGENT1, 'GET', '/shops?debt=1')).json());
      expect(debt.items.map((i) => [i.name, i.debt])).toEqual([['MOCK Termiz Market', 2_300_000]]);
      const stale = shopListSchema.parse((await as(AGENT1, 'GET', '/shops?stale=1')).json());
      expect(stale.items.map((i) => i.name)).not.toContain('MOCK Termiz Market');
      expect(stale.total).toBe(SEED_SHOPS.length - 1);

      await database.db
        .update(s.shops)
        .set({ status: 'BLOCKED' })
        .where(eq(s.shops.name, 'MOCK Oila supermarket'));
      const agentList = shopListSchema.parse((await as(AGENT1, 'GET', '/shops')).json());
      expect(agentList.items.map((i) => i.name)).not.toContain('MOCK Oila supermarket');
      const adminList = shopListSchema.parse((await as(ADMIN, 'GET', '/shops')).json());
      expect(adminList.items.map((i) => i.name)).toContain('MOCK Oila supermarket');
      await database.db
        .update(s.shops)
        .set({ status: 'ACTIVE' })
        .where(eq(s.shops.name, 'MOCK Oila supermarket'));
    });
  });

  /* ---------------------------------------------------------------- yaratish */

  describe('yangi magazin', () => {
    it('saqlanadi: viloyat/tuman komponentlardan, diler — egasi va biriktirilgan', async () => {
      const res = await as(AGENT1, 'POST', '/shops', newShop());
      expect(res.statusCode, res.body).toBe(201);
      const shop = shopSchema.parse(res.json());
      expect(shop).toMatchObject({
        name: 'Yangi Baraka',
        ownerPhone: '+998931112233',
        addressText: "Denov, Amir Temur ko'chasi, 40-uy",
        region: 'Surxondaryo',
        district: 'Denov tumani',
        isMine: true,
        canEdit: true,
        createdByName: 'MOCK Agent Jasur',
        lat: 38.2801,
        lng: 67.9102,
      });
      const got = shopSchema.parse((await as(AGENT2, 'GET', `/shops/${shop.id}`)).json());
      expect(got.isMine).toBe(false);
      expect(got.canEdit).toBe(false);
    });

    it('50 m ichida nomi o‘xshash — 409 SHOP_DUPLICATE_SUSPECT, force bilan saqlanadi', async () => {
      // MOCK Mehrob market: 38.2672, 67.8981 → ~18 m sharqda.
      const input = newShop({
        name: 'Mehrob',
        ownerPhone: '+998931110000',
        lat: 38.2672,
        lng: 67.8983,
      });
      const res = await as(AGENT2, 'POST', '/shops', input);
      expect(res.statusCode, res.body).toBe(409);
      const err = apiErrorSchema.parse(res.json()).error;
      expect(err.code).toBe('SHOP_DUPLICATE_SUSPECT');
      const { candidates } = shopDuplicateDetailsSchema.parse(err.details);
      expect(candidates[0]).toMatchObject({ name: 'MOCK Mehrob market', samePhone: false });
      expect(candidates[0]?.distanceM).toBeLessThan(50);

      const forced = await as(AGENT2, 'POST', '/shops', { ...input, force: true });
      expect(forced.statusCode, forced.body).toBe(201);
    });

    it('telefoni bir xil — masofadan qat’i nazar ogohlantiradi; 50 m dan uzoq va boshqa nom — yo‘q', async () => {
      const samePhone = await as(
        AGENT2,
        'POST',
        '/shops',
        newShop({ name: 'Butunlay boshqa', ownerPhone: '+998900000024', lat: 38.5, lng: 67.5 }),
      );
      expect(samePhone.statusCode).toBe(409);
      const { candidates } = shopDuplicateDetailsSchema.parse(
        apiErrorSchema.parse(samePhone.json()).error.details,
      );
      expect(candidates[0]).toMatchObject({ name: 'MOCK Termiz Market', samePhone: true });

      const far = await as(
        AGENT2,
        'POST',
        '/shops',
        newShop({ name: 'Mehrob', ownerPhone: '+998931110001', lat: 38.2672, lng: 67.9001 }),
      );
      expect(far.statusCode, far.body).toBe(201);
    });

    it('offline clientId — ikki marta yuborilsa bitta magazin', async () => {
      const clientId = ulid();
      const input = newShop({
        name: 'Offline Market',
        ownerPhone: '+998931119999',
        lat: 38.3,
        lng: 67.95,
        clientId,
      });
      const first = await as(AGENT1, 'POST', '/shops', input);
      expect(first.statusCode, first.body).toBe(201);
      const second = await as(AGENT1, 'POST', '/shops', input);
      expect(second.statusCode).toBe(200);
      expect(shopSchema.parse(second.json()).id).toBe(shopSchema.parse(first.json()).id);
      // Boshqa diler bir xil clientId bilan — rad.
      expect((await as(AGENT2, 'POST', '/shops', input)).statusCode).toBe(409);
    });

    it('validatsiya: telefon noto‘g‘ri — 400; ombor — 403', async () => {
      expect((await as(AGENT1, 'POST', '/shops', newShop({ ownerPhone: '123' }))).statusCode).toBe(
        400,
      );
      expect((await as(WAREHOUSE, 'POST', '/shops', newShop())).statusCode).toBe(403);
    });

    it('rasm: WebP yuklanadi, magazinga biriktiriladi va ochiq URL orqali beriladi', async () => {
      const up = await app.inject({
        method: 'POST',
        url: '/api/v1/shop-photos',
        headers: { authorization: `Bearer ${await token(AGENT1)}`, 'content-type': 'image/webp' },
        payload: WEBP,
      });
      expect(up.statusCode, up.body).toBe(201);
      const { key, url: photoUrl } = up.json<{ key: string; url: string }>();
      const created = await as(
        AGENT1,
        'POST',
        '/shops',
        newShop({
          name: 'Rasmli',
          ownerPhone: '+998931117777',
          lat: 38.31,
          lng: 67.96,
          photoKey: key,
          ownerPhotoKey: key,
        }),
      );
      expect(created.statusCode, created.body).toBe(201);
      expect(shopSchema.parse(created.json()).photoUrl).toBe(photoUrl);
      // B67: egasining rasmi ham shu yo'l bilan saqlanadi.
      expect(shopSchema.parse(created.json()).ownerPhotoUrl).toBe(photoUrl);
      const img = await app.inject({ method: 'GET', url: photoUrl });
      expect(img.statusCode).toBe(200);
      expect(img.headers['content-type']).toBe('image/webp');

      const bad = await as(
        AGENT1,
        'POST',
        '/shops',
        newShop({
          name: 'Rasmsiz',
          ownerPhone: '+998931117778',
          lat: 38.32,
          lng: 67.97,
          photoKey: `shops/${ulid()}.webp`,
        }),
      );
      expect(bad.statusCode).toBe(400);
      const badOwner = await as(
        AGENT1,
        'POST',
        '/shops',
        newShop({
          name: 'Egasi rasmsiz',
          ownerPhone: '+998931117779',
          lat: 38.33,
          lng: 67.98,
          ownerPhotoKey: `shops/${ulid()}.webp`,
        }),
      );
      expect(badOwner.statusCode).toBe(400);
    });
  });

  /* ---------------------------------------------------------------- tahrir */

  describe('tahrir', () => {
    it('o‘zi qo‘shgan — darhol; boshqasiniki — so‘rov (magazin o‘zgarmaydi); admin — darhol', async () => {
      const list = shopListSchema.parse(
        (await as(AGENT1, 'GET', '/shops?mine=1&sort=name')).json(),
      );
      const own = list.items.find((i) => i.name === 'MOCK Mehrob market');
      expect(own).toBeDefined();
      const r1 = shopPatchResponseSchema.parse(
        (
          await as(AGENT1, 'PATCH', `/shops/${own?.id ?? ''}`, { landmark: 'Bozor darvozasi' })
        ).json(),
      );
      expect(r1).toMatchObject({ applied: true, requestId: null });
      expect(r1.shop.landmark).toBe('Bozor darvozasi');

      const r2 = shopPatchResponseSchema.parse(
        (
          await as(AGENT2, 'PATCH', `/shops/${own?.id ?? ''}`, { ownerFullName: 'Boshqa Egasi' })
        ).json(),
      );
      expect(r2.applied).toBe(false);
      expect(r2.requestId).toMatch(/^[0-9A-Z]{26}$/);
      expect(r2.shop.ownerFullName).toBe('MOCK Egasi 1');
      const [req] = await database.db
        .select()
        .from(s.shopChangeRequests)
        .where(eq(s.shopChangeRequests.publicId, r2.requestId ?? ''));
      expect(req).toMatchObject({ status: 'PENDING', changes: { ownerFullName: 'Boshqa Egasi' } });

      const r3 = shopPatchResponseSchema.parse(
        (
          await as(ADMIN, 'PATCH', `/shops/${own?.id ?? ''}`, { ownerFullName: 'Admin Egasi' })
        ).json(),
      );
      expect(r3.applied).toBe(true);
      expect(r3.shop.ownerFullName).toBe('Admin Egasi');
    });

    it('koordinata yarim berilsa — 400; yo‘q magazin — 404', async () => {
      const list = shopListSchema.parse((await as(AGENT1, 'GET', '/shops?mine=1')).json());
      const id = list.items[0]?.id ?? '';
      expect((await as(AGENT1, 'PATCH', `/shops/${id}`, { lat: 38.1 })).statusCode).toBe(400);
      expect((await as(AGENT1, 'PATCH', `/shops/${ulid()}`, { landmark: 'x' })).statusCode).toBe(
        404,
      );
    });
  });

  /* ---------------------------------------------------------------- sinxron */

  describe('offline sinxron', () => {
    it('since dan keyin o‘zgarganlar va olib tashlanganlar', async () => {
      const full = shopSyncSchema.parse((await as(AGENT1, 'GET', '/shops/sync')).json());
      expect(full.items.length).toBeGreaterThanOrEqual(SEED_SHOPS.length);
      const since = full.serverTime;
      await new Promise((r) => setTimeout(r, 20));

      const empty = shopSyncSchema.parse(
        (await as(AGENT1, 'GET', `/shops/sync?since=${encodeURIComponent(since)}`)).json(),
      );
      expect(empty.items).toHaveLength(0);

      await database.db
        .update(s.shops)
        .set({ landmark: 'yangilandi' })
        .where(eq(s.shops.name, "MOCK Baraka do'koni"));
      await database.db
        .update(s.shops)
        .set({ status: 'BLOCKED' })
        .where(eq(s.shops.name, 'MOCK Denov Ulgurji'));
      const delta = shopSyncSchema.parse(
        (await as(AGENT1, 'GET', `/shops/sync?since=${encodeURIComponent(since)}`)).json(),
      );
      expect(delta.items.map((i) => i.name)).toEqual(["MOCK Baraka do'koni"]);
      const blocked = full.items.find((i) => i.name === 'MOCK Denov Ulgurji');
      expect(delta.removed).toEqual([blocked?.id]);
    });
  });

  describe('B70: qarz limiti', () => {
    it('yangi magazin — standart 2 mln; agent o‘zinikini darhol, boshqasinikini so‘rov bilan o‘zgartiradi', async () => {
      const created = shopSchema.parse(
        (
          await as(
            AGENT1,
            'POST',
            '/shops',
            newShop({ name: 'Limitli', ownerPhone: '+998931118801', lat: 38.41, lng: 67.91 }),
          )
        ).json(),
      );
      expect(created.creditLimit).toBe(2_000_000);
      const custom = shopSchema.parse(
        (
          await as(
            AGENT1,
            'POST',
            '/shops',
            newShop({
              name: 'Limit 5',
              ownerPhone: '+998931118802',
              lat: 38.42,
              lng: 67.92,
              creditLimit: 5_000_000,
            }),
          )
        ).json(),
      );
      expect(custom.creditLimit).toBe(5_000_000);

      const own = shopPatchResponseSchema.parse(
        (await as(AGENT1, 'PATCH', `/shops/${created.id}`, { creditLimit: 3_500_000 })).json(),
      );
      expect(own.applied).toBe(true);
      expect(own.shop.creditLimit).toBe(3_500_000);
      const [audit] = await database.db
        .select()
        .from(s.auditLogs)
        .where(eq(s.auditLogs.action, 'shop.credit_limit'));
      expect(audit?.after).toEqual({ creditLimit: 3_500_000 });

      const other = shopPatchResponseSchema.parse(
        (await as(AGENT2, 'PATCH', `/shops/${created.id}`, { creditLimit: 9_000_000 })).json(),
      );
      expect(other.applied).toBe(false);
      expect(other.requestId).not.toBeNull();
      expect(
        (await as(AGENT1, 'PATCH', `/shops/${created.id}`, { creditLimit: -1 })).statusCode,
      ).toBe(400);
    });
  });
});
