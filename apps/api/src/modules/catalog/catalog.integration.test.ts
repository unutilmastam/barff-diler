import {
  adminProductListSchema,
  adminProductSchema,
  apiErrorSchema,
  authTokenResponseSchema,
  catalogListSchema,
  categorySchema,
  priceListItemsResponseSchema,
  priceListSchema,
  type ProductInput,
} from '@barff/shared';
import bcrypt from 'bcryptjs';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildApp } from '../../app';
import { loadEnv } from '../../config';
import { createDatabase, type Database } from '../../db/client';
import { runMigrations } from '../../db/migrate';
import * as s from '../../db/schema';
import { DEFAULT_SEED_PASSWORD, seed } from '../../db/seed';
import { SEED_PRODUCTS, SEED_STAFF } from '../../db/seed-data';
import { ProductImageStore } from '../../lib/files';
import { ulid } from '../../lib/ulid';

const url = process.env.TEST_DATABASE_URL;

const staffPhone = (role: string) => SEED_STAFF.find((u) => u.role === role)?.phone ?? '';
/** v2: Diler — savdo agenti (AGENT). Magazin tanlanmagan — standart narx turi (B08: `?shopId=`). */
const AGENT = SEED_STAFF.find((u) => u.role === 'AGENT')?.phone ?? '';
const OWNER_PHONE = '+998900000099';

const MOCK_WEBP_400 = readFileSync(
  resolve(import.meta.dirname, '../../../../../assets/products/granat/granat-350-front-400.webp'),
);
const MOCK_WEBP = readFileSync(
  resolve(import.meta.dirname, '../../../../../assets/products/granat/granat-350-front-480.webp'),
);

describe.skipIf(!url)('Katalog va narxlar API (MySQL)', () => {
  let database: Database;
  let app: FastifyInstance;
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
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    payload?: unknown,
  ) =>
    app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { authorization: `Bearer ${await token(phone)}` },
      ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
    });

  const ADMIN = staffPhone('ADMIN');
  const MANAGER = staffPhone('MANAGER');
  const WAREHOUSE = staffPhone('WAREHOUSE');

  beforeAll(async () => {
    database = createDatabase(url ?? '');
    await runMigrations(database, () => undefined);
    await seed(database, { reset: true, log: () => undefined });
    // Direktor (OWNER) — seed'da yo'q, test uchun.
    await database.db.insert(s.users).values({
      publicId: ulid(),
      phone: OWNER_PHONE,
      passwordHash: await bcrypt.hash(DEFAULT_SEED_PASSWORD, 4),
      fullName: 'MOCK Direktor',
      role: 'OWNER',
    });
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test' }),
      database: createDatabase(url ?? ''),
      images: new ProductImageStore(
        mkdtempSync(join(tmpdir(), 'barff-uploads-')),
        ProductImageStore.defaultMockDirs(),
      ),
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await seed(database, { reset: true, log: () => undefined });
    await database.close();
  });

  describe('diler (AGENT) katalogi', () => {
    it('standart narx turidagi narx; aniq qoldiq ko‘rinmaydi', async () => {
      const wholesale = catalogListSchema.parse((await as(AGENT, 'GET', '/products')).json());
      expect(wholesale.items).toHaveLength(SEED_PRODUCTS.length);
      const granat = SEED_PRODUCTS.find((p) => p.flavor === 'granat');
      const w = wholesale.items.find((p) => p.flavor === 'granat');
      expect(w?.packPrice).toBe(granat?.packPrice);
      // Javobda on_hand / reserved yo'q — faqat holat
      const raw = (await as(AGENT, 'GET', '/products')).body;
      expect(raw).not.toMatch(/onHand|reserved|minLevel|location/);
      expect(w?.imageUrl).toBe('/api/v1/files/products/mock-granat.webp');
    });

    it('availability: 8 blok, min 10 → LOW', async () => {
      const list = catalogListSchema.parse((await as(AGENT, 'GET', '/products')).json());
      expect(list.items.find((p) => p.flavor === 'shaftoli')?.availability).toBe('LOW');
      expect(list.items.find((p) => p.flavor === 'apelsin')?.availability).toBe('IN_STOCK');
    });

    it('qidiruv (lotin/kirill/rus) va kategoriya filtri', async () => {
      const q = async (query: string) =>
        catalogListSchema.parse((await as(AGENT, 'GET', `/products?${query}`)).json()).items;
      expect((await q('q=anor')).map((p) => p.flavor)).toEqual(['granat']);
      expect((await q(`q=${encodeURIComponent('Гранат')}`)).map((p) => p.flavor)).toEqual([
        'granat',
      ]);
      expect(await q('q=%25')).toHaveLength(0); // LIKE belgisi ekranlangan
      const premium = await q('category=premium');
      expect(premium.length).toBeGreaterThan(0);
      expect(premium.every((p) => p.category === 'premium')).toBe(true);
    });

    it('GET /products/:id; noma’lum → 404; kategoriyalar', async () => {
      const list = catalogListSchema.parse((await as(AGENT, 'GET', '/products')).json());
      const first = list.items[0];
      const one = await as(AGENT, 'GET', `/products/${first?.id ?? ''}`);
      expect(one.statusCode).toBe(200);
      expect(one.json()).toEqual(first);
      const missing = await as(AGENT, 'GET', `/products/${ulid()}`);
      expect(missing.statusCode).toBe(404);
      const cats = await as(AGENT, 'GET', '/categories');
      expect(cats.statusCode).toBe(200);
      expect(
        z
          .array(z.object({ slug: z.string() }))
          .parse(cats.json())
          .map((c) => c.slug),
      ).toEqual(['klassik', 'premium']);
    });

    it('kirmagan — 401', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/v1/products' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('rasmlar', () => {
    it('MOCK rasm ochiq, keshlanadi; yo‘l belgilari — 404', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/files/products/mock-granat.webp',
      });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('image/webp');
      expect(res.rawPayload.length).toBe(MOCK_WEBP.length);
      for (const bad of ['..%2F..%2Fpackage.json', 'mock-yoq.webp', 'a.gif']) {
        const r = await app.inject({ method: 'GET', url: `/api/v1/files/products/${bad}` });
        expect(r.statusCode, bad).toBe(404);
      }
    });

    it('yuklash: faqat ADMIN/MANAGER, mazmun tekshiriladi', async () => {
      const upload = async (phone: string, body: Buffer, type = 'image/webp') =>
        app.inject({
          method: 'POST',
          url: '/api/v1/admin/product-images',
          headers: { authorization: `Bearer ${await token(phone)}`, 'content-type': type },
          payload: body,
        });
      expect((await upload(AGENT, MOCK_WEBP)).statusCode).toBe(403);
      const fake = await upload(MANAGER, Buffer.from('<svg onload=alert(1)>'), 'image/png');
      expect(fake.statusCode).toBe(400);
      expect((await upload(MANAGER, MOCK_WEBP, 'text/html')).statusCode).toBe(415);

      const ok = await upload(MANAGER, MOCK_WEBP);
      expect(ok.statusCode, ok.body).toBe(201);
      const { key, url: imgUrl } = z.object({ key: z.string(), url: z.string() }).parse(ok.json());
      expect(key).toMatch(/^products\/[0-9A-Z]{26}\.webp$/);
      const back = await app.inject({ method: 'GET', url: imgUrl });
      expect(back.statusCode).toBe(200);
      expect(back.headers['cache-control']).toContain('immutable');
    });
  });

  describe('magazin narxi (?shopId=, B08)', () => {
    it('diler magazin tanlasa — o‘sha magazinning narx turi; noma’lum/o‘chirilgan — 404', async () => {
      const lists = z
        .array(priceListSchema)
        .parse((await as(ADMIN, 'GET', '/admin/price-lists')).json());
      const def = lists.find((l) => l.isDefault);
      const created = await as(ADMIN, 'POST', '/admin/price-lists', {
        name: 'Do‘kon −10% (MOCK)',
        copyFromId: def?.id,
        percent: -10,
      });
      expect(created.statusCode, created.body).toBe(201);
      const cheap = priceListSchema.parse(created.json());
      const [shop] = await database.db
        .select({ id: s.shops.id, publicId: s.shops.publicId, priceListId: s.shops.priceListId })
        .from(s.shops)
        .where(isNull(s.shops.deletedAt))
        .limit(1);
      if (!shop) throw new Error('seed magazin yo‘q');
      await database.db
        .update(s.shops)
        .set({ priceListId: cheap.id })
        .where(eq(s.shops.id, shop.id));
      try {
        const base = catalogListSchema.parse((await as(AGENT, 'GET', '/products')).json()).items;
        const mine = catalogListSchema.parse(
          (await as(AGENT, 'GET', `/products?shopId=${shop.publicId}`)).json(),
        ).items;
        const g = base.find((p) => p.flavor === 'granat');
        expect(
          catalogListSchema.parse((await as(AGENT, 'GET', '/products')).json()).minOrderAmount,
        ).toBe(500_000);
        const gm = mine.find((p) => p.id === g?.id);
        expect(gm?.packPrice).toBe(Math.round((g?.packPrice ?? 0) * 0.9));

        const one = await as(AGENT, 'GET', `/products/${g?.id ?? ''}?shopId=${shop.publicId}`);
        expect(one.statusCode).toBe(200);
        expect(z.object({ packPrice: z.number() }).parse(one.json()).packPrice).toBe(gm?.packPrice);

        expect((await as(AGENT, 'GET', `/products?shopId=${ulid()}`)).statusCode).toBe(404);
        expect((await as(AGENT, 'GET', '/products?shopId=yomon')).statusCode).toBe(400);

        // Diler faqat o'z magazinlarini ko'rsa — begona magazin narxi berilmaydi.
        await database.db
          .update(s.settings)
          .set({ value: false })
          .where(eq(s.settings.key, 'agent_can_see_all_shops'));
        await database.db
          .update(s.shops)
          .set({ createdBy: null, assignedAgentId: null })
          .where(eq(s.shops.id, shop.id));
        expect((await as(AGENT, 'GET', `/products?shopId=${shop.publicId}`)).statusCode).toBe(404);
        // Xodim (admin) uchun cheklov yo'q.
        expect((await as(ADMIN, 'GET', `/products?shopId=${shop.publicId}`)).statusCode).toBe(200);
      } finally {
        await database.db
          .update(s.settings)
          .set({ value: true })
          .where(eq(s.settings.key, 'agent_can_see_all_shops'));
        await database.db
          .update(s.shops)
          .set({ priceListId: shop.priceListId })
          .where(eq(s.shops.id, shop.id));
      }
    });
  });

  describe('rasm variantlari (200/400/800, B08)', () => {
    it('MOCK: -400 varianti alohida fayl; noma’lum o‘lcham — 404', async () => {
      const r = await app.inject({
        method: 'GET',
        url: '/api/v1/files/products/mock-granat-400.webp',
      });
      expect(r.statusCode).toBe(200);
      expect(r.rawPayload.length).toBe(MOCK_WEBP_400.length);
      const bad = await app.inject({
        method: 'GET',
        url: '/api/v1/files/products/mock-granat-300.webp',
      });
      expect(bad.statusCode).toBe(404);
    });

    it('yuklangan rasm: variant yuklanadi; yo‘q variant — asosiy fayl', async () => {
      const post = async (path: string, body: Buffer, type = 'image/webp') =>
        app.inject({
          method: 'POST',
          url: `/api/v1${path}`,
          headers: { authorization: `Bearer ${await token(MANAGER)}`, 'content-type': type },
          payload: body,
        });
      const main = await post('/admin/product-images', MOCK_WEBP);
      expect(main.statusCode).toBe(201);
      const { key, url: mainUrl } = z
        .object({ key: z.string(), url: z.string() })
        .parse(main.json());

      const v = await post(`/admin/product-images?for=${key}&width=400`, MOCK_WEBP_400);
      expect(v.statusCode, v.body).toBe(201);
      const vUrl = z.object({ url: z.string() }).parse(v.json()).url;
      expect(vUrl).toBe(mainUrl.replace('.webp', '-400.webp'));
      const got = await app.inject({ method: 'GET', url: vUrl });
      expect(got.rawPayload.length).toBe(MOCK_WEBP_400.length);
      expect(got.headers['cache-control']).not.toContain('immutable');

      const fallback = await app.inject({
        method: 'GET',
        url: mainUrl.replace('.webp', '-200.webp'),
      });
      expect(fallback.statusCode).toBe(200);
      expect(fallback.rawPayload.length).toBe(MOCK_WEBP.length);

      expect((await post(`/admin/product-images?for=${key}`, MOCK_WEBP_400)).statusCode).toBe(400);
      expect(
        (await post(`/admin/product-images?for=${key}&width=300`, MOCK_WEBP_400)).statusCode,
      ).toBe(400);
      expect(
        (await post(`/admin/product-images?for=products/${ulid()}.webp&width=200`, MOCK_WEBP))
          .statusCode,
      ).toBe(400);
    });
  });

  describe('admin: mahsulotlar', () => {
    const input = (over: Partial<ProductInput> = {}): ProductInput => ({
      slug: 'test-anor-1l',
      categorySlug: 'premium',
      nameUz: 'Test anor 1 L',
      nameUzCyrl: 'Тест анор 1 Л',
      nameRu: 'Тест гранат 1 л',
      flavor: 'granat',
      volumeMl: 1000,
      measureUnit: 'ml',
      packSize: 6,
      packWeightG: 6500,
      shelfLifeDays: 365,
      sku: 'TEST-ANOR-1L',
      barcode: '',
      imageKey: 'products/mock-granat.webp',
      isActive: true,
      sort: 50,
      minLevel: 5,
      location: 'C-01',
      ...over,
    });

    it('RBAC: diler, omborchi — 403; direktor faqat ko‘radi', async () => {
      expect((await as(AGENT, 'GET', '/admin/products')).statusCode).toBe(403);
      expect((await as(WAREHOUSE, 'GET', '/admin/products')).statusCode).toBe(403);
      expect((await as(OWNER_PHONE, 'GET', '/admin/products')).statusCode).toBe(200);
      expect((await as(OWNER_PHONE, 'POST', '/admin/products', input())).statusCode).toBe(403);
      expect((await as(OWNER_PHONE, 'GET', '/admin/price-lists')).statusCode).toBe(200);
    });

    it('yaratish → narxsiz dilerga ko‘rinmaydi → narx qo‘yilgach ko‘rinadi → nofaol → yo‘q', async () => {
      const created = await as(MANAGER, 'POST', '/admin/products', input());
      expect(created.statusCode, created.body).toBe(201);
      const product = adminProductSchema.parse(created.json());
      expect(product).toMatchObject({
        slug: 'test-anor-1l',
        barcode: null,
        defaultPackPrice: null,
        stock: { onHand: 0, reserved: 0, available: 0, minLevel: 5, location: 'C-01' },
        availability: 'OUT',
        isMock: false,
      });

      const dealerSees = async () =>
        catalogListSchema
          .parse((await as(AGENT, 'GET', '/products')).json())
          .items.some((p) => p.id === product.id);
      expect(await dealerSees()).toBe(false);

      // Standart narx turi (diler magazin tanlamaganda shu narxni ko'radi)
      const [defaultList] = await database.db
        .select({ id: s.priceLists.id })
        .from(s.priceLists)
        .where(eq(s.priceLists.isDefault, true));
      const put = await as(MANAGER, 'PUT', `/admin/price-lists/${String(defaultList?.id)}/items`, {
        items: [{ productId: product.id, packPrice: 210_000 }],
      });
      expect(put.statusCode, put.body).toBe(200);
      const items = priceListItemsResponseSchema.parse(put.json()).items;
      expect(items.find((i) => i.productId === product.id)?.packPrice).toBe(210_000);
      expect(await dealerSees()).toBe(true);

      const patched = await as(MANAGER, 'PATCH', `/admin/products/${product.id}`, {
        isActive: false,
        minLevel: 8,
        nameUz: 'Test anor 1 L (yangi)',
      });
      expect(patched.statusCode, patched.body).toBe(200);
      expect(adminProductSchema.parse(patched.json())).toMatchObject({
        isActive: false,
        name: { uz: 'Test anor 1 L (yangi)' },
        stock: { minLevel: 8, location: 'C-01' },
      });
      expect(await dealerSees()).toBe(false);

      const audit = await database.db
        .select()
        .from(s.auditLogs)
        .where(and(eq(s.auditLogs.entity, 'product'), eq(s.auditLogs.entityId, product.id)));
      expect(audit.map((a) => a.action).sort()).toEqual(['product.create', 'product.update']);
    });

    it('slug / SKU band — 409, noma’lum kategoriya — 400, validatsiya — 400', async () => {
      const dup = await as(MANAGER, 'POST', '/admin/products', input());
      expect(dup.statusCode).toBe(409);
      expect(apiErrorSchema.parse(dup.json()).error.details).toEqual({ field: 'slug' });
      const sku = await as(MANAGER, 'POST', '/admin/products', input({ slug: 'boshqa-slug' }));
      expect(sku.statusCode).toBe(409);
      const cat = await as(
        MANAGER,
        'POST',
        '/admin/products',
        input({ slug: 'yana-boshqa', sku: null, categorySlug: 'yoq' }),
      );
      expect(cat.statusCode).toBe(400);
      const bad = await as(MANAGER, 'POST', '/admin/products', input({ volumeMl: 1.5 }));
      expect(bad.statusCode).toBe(400);
      expect(apiErrorSchema.parse(bad.json()).error.code).toBe('VALIDATION_ERROR');
    });

    it('o‘chirish — yumshoq: ro‘yxatdan yo‘qoladi, slug bo‘shaydi', async () => {
      const list = adminProductListSchema.parse(
        (await as(ADMIN, 'GET', '/admin/products?q=Test%20anor')).json(),
      );
      const target = list.items[0];
      expect(target).toBeDefined();
      const del = await as(ADMIN, 'DELETE', `/admin/products/${target?.id ?? ''}`);
      expect(del.statusCode).toBe(200);
      expect((await as(ADMIN, 'GET', `/admin/products/${target?.id ?? ''}`)).statusCode).toBe(404);
      const [row] = await database.db
        .select()
        .from(s.products)
        .where(eq(s.products.publicId, target?.id ?? ''));
      expect(row?.deletedAt).not.toBeNull();
      // Xuddi shu slug bilan qayta yaratish mumkin
      const again = await as(MANAGER, 'POST', '/admin/products', input());
      expect(again.statusCode, again.body).toBe(201);
    });

    it('B30: sodda forma — slug, nom, kategoriya, ta’m avtomatik; narx va og‘irlik birligi', async () => {
      const body = {
        nameUz: 'Sodda olma',
        volumeMl: 500,
        measureUnit: 'g',
        packSize: 10,
        imageKey: 'products/mock-granat.webp',
        packPrice: 120_000,
      };
      const a = await as(MANAGER, 'POST', '/admin/products', body);
      expect(a.statusCode, a.body).toBe(201);
      const p = adminProductSchema.parse(a.json());
      expect(p.slug).toBe('sodda-olma-500g');
      expect(p.name.uzCyrl).toBe('Содда олма');
      expect(p.name.ru).toBe('Sodda olma');
      expect(p.flavor).toBe('olma');
      expect(p.measureUnit).toBe('g');
      expect(p.defaultPackPrice).toBe(120_000);
      // Ikkinchisi — slug band bo'lsa "-2"
      const b = adminProductSchema.parse(
        (await as(MANAGER, 'POST', '/admin/products', body)).json(),
      );
      expect(b.slug).toBe('sodda-olma-500g-2');
      // PATCH: narxni o'zgartirish, faqat yuborilgan maydon
      const patched = adminProductSchema.parse(
        (await as(MANAGER, 'PATCH', `/admin/products/${p.id}`, { packPrice: 130_000 })).json(),
      );
      expect(patched.defaultPackPrice).toBe(130_000);
      expect(patched.isActive).toBe(true);
      expect(patched.name.ru).toBe('Sodda olma');
    });

    it('B35: yangi kategoriya formadan — nomi bilan; takror nom — o‘sha; mahsulot unga tushadi', async () => {
      const a = await as(MANAGER, 'POST', '/admin/categories', { name: 'Yangi turkum B35' });
      expect(a.statusCode, a.body).toBe(201);
      const cat = categorySchema.parse(a.json());
      expect(cat.slug).toBe('yangi-turkum-b35');
      expect(cat.name.uz).toBe('Yangi turkum B35');
      const again = categorySchema.parse(
        (await as(ADMIN, 'POST', '/admin/categories', { name: ' Yangi turkum B35 ' })).json(),
      );
      expect(again.slug).toBe(cat.slug);
      const list = z.array(categorySchema).parse((await as(ADMIN, 'GET', '/categories')).json());
      expect(list.some((c) => c.slug === cat.slug)).toBe(true);
      const p = await as(MANAGER, 'POST', '/admin/products', {
        nameUz: 'B35 sharbat',
        volumeMl: 1000,
        packSize: 6,
        imageKey: 'products/mock-granat.webp',
        categorySlug: cat.slug,
      });
      expect(p.statusCode, p.body).toBe(201);
      expect(adminProductSchema.parse(p.json()).categorySlug).toBe(cat.slug);
      // Ombor kategoriya yarata olmaydi; bo'sh nom — 400
      expect((await as(WAREHOUSE, 'POST', '/admin/categories', { name: 'X kat' })).statusCode).toBe(
        403,
      );
      expect((await as(ADMIN, 'POST', '/admin/categories', { name: ' ' })).statusCode).toBe(400);
    });

    it('filtr: status=inactive', async () => {
      const res = await as(ADMIN, 'GET', '/admin/products?status=inactive');
      const list = adminProductListSchema.parse(res.json());
      expect(list.items.every((p) => !p.isActive)).toBe(true);
    });
  });

  describe('admin: narx turlari', () => {
    it('ro‘yxat, nusxa −5%, standart almashtirish', async () => {
      const lists = z
        .array(priceListSchema)
        .parse((await as(ADMIN, 'GET', '/admin/price-lists')).json());
      const wholesale = lists.find((l) => l.isDefault);
      expect(wholesale?.shopCount).toBeGreaterThan(0);

      const created = await as(ADMIN, 'POST', '/admin/price-lists', {
        name: 'Aksiya (MOCK)',
        copyFromId: wholesale?.id,
        percent: -5,
      });
      expect(created.statusCode, created.body).toBe(201);
      const promo = priceListSchema.parse(created.json());
      expect(promo).toMatchObject({ isDefault: false, shopCount: 0 });
      expect(promo.pricedCount).toBe(wholesale?.pricedCount);

      const items = priceListItemsResponseSchema.parse(
        (await as(ADMIN, 'GET', `/admin/price-lists/${String(promo.id)}/items`)).json(),
      ).items;
      const granat = SEED_PRODUCTS.find((p) => p.flavor === 'granat');
      expect(items.find((i) => i.flavor === 'granat' && i.volumeMl === 350)?.packPrice).toBe(
        Math.round((granat?.packPrice ?? 0) * 0.95),
      );

      expect(
        (await as(ADMIN, 'POST', '/admin/price-lists', { name: 'Aksiya (MOCK)' })).statusCode,
      ).toBe(409);

      const def = await as(ADMIN, 'PATCH', `/admin/price-lists/${String(promo.id)}`, {
        isDefault: true,
      });
      expect(def.statusCode).toBe(200);
      const after = z
        .array(priceListSchema)
        .parse((await as(ADMIN, 'GET', '/admin/price-lists')).json());
      expect(after.filter((l) => l.isDefault).map((l) => l.id)).toEqual([promo.id]);
    });

    it('narxni olib tashlash (null), noma’lum mahsulot — 400, kasr narx — 400', async () => {
      const lists = z
        .array(priceListSchema)
        .parse((await as(ADMIN, 'GET', '/admin/price-lists')).json());
      const list = lists[0];
      const items = priceListItemsResponseSchema.parse(
        (await as(ADMIN, 'GET', `/admin/price-lists/${String(list?.id)}/items`)).json(),
      ).items;
      const first = items.find((i) => i.packPrice !== null);
      const path = `/admin/price-lists/${String(list?.id)}/items`;
      const removed = await as(ADMIN, 'PUT', path, {
        items: [{ productId: first?.productId, packPrice: null }],
      });
      expect(removed.statusCode).toBe(200);
      expect(
        priceListItemsResponseSchema
          .parse(removed.json())
          .items.find((i) => i.productId === first?.productId)?.packPrice,
      ).toBeNull();
      expect(
        (await as(ADMIN, 'PUT', path, { items: [{ productId: ulid(), packPrice: 1000 }] }))
          .statusCode,
      ).toBe(400);
      expect(
        (
          await as(ADMIN, 'PUT', path, {
            items: [{ productId: first?.productId, packPrice: 99.5 }],
          })
        ).statusCode,
      ).toBe(400);
      expect((await as(MANAGER, 'GET', '/admin/price-lists/999999/items')).statusCode).toBe(404);
    });
  });
});
