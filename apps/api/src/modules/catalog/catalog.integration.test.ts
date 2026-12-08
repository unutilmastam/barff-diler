import {
  adminProductListSchema,
  adminProductSchema,
  apiErrorSchema,
  authTokenResponseSchema,
  catalogListSchema,
  priceListItemsResponseSchema,
  priceListSchema,
  type ProductInput,
} from '@barff/shared';
import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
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
import { SEED_DEALERS, SEED_PRODUCTS, SEED_STAFF } from '../../db/seed-data';
import { ProductImageStore } from '../../lib/files';
import { ulid } from '../../lib/ulid';

const url = process.env.TEST_DATABASE_URL;

const staffPhone = (role: string) => SEED_STAFF.find((u) => u.role === role)?.phone ?? '';
const WHOLESALE_DEALER = SEED_DEALERS.find((d) => d.priceList === 'wholesale')?.phone ?? '';
const VIP_DEALER = SEED_DEALERS.find((d) => d.priceList === 'vip')?.phone ?? '';
const OWNER_PHONE = '+998900000099';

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

  describe('diler katalogi', () => {
    it('o‘z narx turidagi narx; aniq qoldiq ko‘rinmaydi', async () => {
      const wholesale = catalogListSchema.parse(
        (await as(WHOLESALE_DEALER, 'GET', '/products')).json(),
      );
      const vip = catalogListSchema.parse((await as(VIP_DEALER, 'GET', '/products')).json());
      expect(wholesale.items).toHaveLength(SEED_PRODUCTS.length);
      const granat = SEED_PRODUCTS.find((p) => p.flavor === 'granat');
      const w = wholesale.items.find((p) => p.flavor === 'granat');
      const v = vip.items.find((p) => p.flavor === 'granat');
      expect(w?.packPrice).toBe(granat?.packPrice);
      expect(v?.packPrice).toBeLessThan(w?.packPrice ?? 0);
      // Javobda on_hand / reserved yo'q — faqat holat
      const raw = (await as(WHOLESALE_DEALER, 'GET', '/products')).body;
      expect(raw).not.toMatch(/onHand|reserved|minLevel|location/);
      expect(w?.imageUrl).toBe('/api/v1/files/products/mock-granat.webp');
    });

    it('availability: 8 yashik, min 10 → LOW', async () => {
      const list = catalogListSchema.parse((await as(WHOLESALE_DEALER, 'GET', '/products')).json());
      expect(list.items.find((p) => p.flavor === 'shaftoli')?.availability).toBe('LOW');
      expect(list.items.find((p) => p.flavor === 'apelsin')?.availability).toBe('IN_STOCK');
    });

    it('qidiruv (lotin/kirill/rus) va kategoriya filtri', async () => {
      const q = async (query: string) =>
        catalogListSchema.parse((await as(WHOLESALE_DEALER, 'GET', `/products?${query}`)).json())
          .items;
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
      const list = catalogListSchema.parse((await as(WHOLESALE_DEALER, 'GET', '/products')).json());
      const first = list.items[0];
      const one = await as(WHOLESALE_DEALER, 'GET', `/products/${first?.id ?? ''}`);
      expect(one.statusCode).toBe(200);
      expect(one.json()).toEqual(first);
      const missing = await as(WHOLESALE_DEALER, 'GET', `/products/${ulid()}`);
      expect(missing.statusCode).toBe(404);
      const cats = await as(WHOLESALE_DEALER, 'GET', '/categories');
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
      expect((await upload(WHOLESALE_DEALER, MOCK_WEBP)).statusCode).toBe(403);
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

  describe('admin: mahsulotlar', () => {
    const input = (over: Partial<ProductInput> = {}): ProductInput => ({
      slug: 'test-anor-1l',
      categorySlug: 'premium',
      nameUz: 'Test anor 1 L',
      nameUzCyrl: 'Тест анор 1 Л',
      nameRu: 'Тест гранат 1 л',
      flavor: 'granat',
      volumeMl: 1000,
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
      expect((await as(WHOLESALE_DEALER, 'GET', '/admin/products')).statusCode).toBe(403);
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
          .parse((await as(WHOLESALE_DEALER, 'GET', '/products')).json())
          .items.some((p) => p.id === product.id);
      expect(await dealerSees()).toBe(false);

      // Diler narx turi
      const [dealer] = await database.db
        .select({ priceListId: s.dealers.priceListId })
        .from(s.dealers)
        .where(eq(s.dealers.contactPhone, WHOLESALE_DEALER));
      const put = await as(
        MANAGER,
        'PUT',
        `/admin/price-lists/${String(dealer?.priceListId)}/items`,
        {
          items: [{ productId: product.id, packPrice: 210_000 }],
        },
      );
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
      expect(wholesale?.dealerCount).toBeGreaterThan(0);

      const created = await as(ADMIN, 'POST', '/admin/price-lists', {
        name: 'Aksiya (MOCK)',
        copyFromId: wholesale?.id,
        percent: -5,
      });
      expect(created.statusCode, created.body).toBe(201);
      const promo = priceListSchema.parse(created.json());
      expect(promo).toMatchObject({ isDefault: false, dealerCount: 0 });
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
