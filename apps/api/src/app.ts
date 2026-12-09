import cookie from '@fastify/cookie';
import { API_PREFIX } from '@barff/shared';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import { authSecrets, licenseSecret, loadEnv, uploadDir, type Env } from './config';
import type { Database } from './db/client';
import {
  PackedPhotoStore,
  ProductImageStore,
  AvatarStore,
  ProofPhotoStore,
  ShopPhotoStore,
  SignatureStore,
} from './lib/files';
import { normalizeApiUrl } from './lib/runtime';
import { TokenService } from './lib/tokens';
import type { Throttle } from './lib/throttle';
import { authRoutes } from './modules/auth/routes';
import { catalogRoutes } from './modules/catalog/routes';
import { GeoService } from './modules/geo/service';
import { licenseRoutes } from './modules/license/routes';
import { warehouseRoutes } from './modules/warehouse/routes';
import { courierRoutes } from './modules/courier/routes';
import { trackingRoutes } from './modules/tracking/routes';
import { dispatchRoutes } from './modules/dispatch/routes';
import { staffRoutes } from './modules/staff/routes';
import { orderRoutes } from './modules/orders/routes';
import { shopRoutes } from './modules/shops/routes';
import { LicenseService } from './modules/license/service';
import { healthRoutes } from './modules/health/routes';
import { authPlugin } from './plugins/auth';
import { docsPlugin } from './plugins/docs';
import { errorHandlerPlugin } from './plugins/error-handler';
import { securityPlugin } from './plugins/security';
import { subscriptionPlugin } from './plugins/subscription';
import { telegramVendorNotifier } from './lib/vendor-telegram';

export interface BuildAppOptions {
  env?: Env;
  database?: Database | null;
  logger?: FastifyServerOptions['logger'];
  /** Testlar uchun: login throttle'ni almashtirish. */
  loginThrottle?: Throttle;
  /** Mahsulot rasmlari ombori (testlarda vaqtinchalik papka). */
  images?: ProductImageStore;
  /** Geokoder (testlarda soxta fetch bilan). Standart — baza bo'lsa env bo'yicha yaratiladi. */
  geo?: GeoService | null;
  /** Obuna xizmati (testlarda soxta vaqt/xabarchi bilan). Standart — baza bo'lsa yaratiladi. */
  license?: LicenseService | null;
}

/** pino: maxfiy sarlavhalar logga tushmaydi. */
export function loggerOptions(env: Env): FastifyServerOptions['logger'] {
  const level = env.LOG_LEVEL ?? (env.NODE_ENV === 'test' ? 'silent' : 'info');
  return {
    level,
    redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
    ...(env.NODE_ENV === 'development'
      ? { transport: { target: 'pino-pretty', options: { translateTime: 'SYS:HH:MM:ss' } } }
      : {}),
  };
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const env = options.env ?? loadEnv({ ...process.env, NODE_ENV: process.env.NODE_ENV ?? 'test' });

  const app = Fastify({
    logger: options.logger ?? loggerOptions(env),
    trustProxy: env.TRUST_PROXY,
    genReqId: (req) => {
      const h = req.headers['x-request-id'];
      return typeof h === 'string' && /^[\w-]{8,64}$/.test(h) ? h : randomUUID();
    },
    bodyLimit: 1024 * 1024,
    // Passenger `/api` prefiksini olib tashlasa ham yo'llar ishlaydi (docs/DEPLOY.md).
    rewriteUrl: (req) => normalizeApiUrl(req.url ?? '/'),
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.decorate('database', options.database ?? null);
  app.addHook('onClose', async () => {
    await app.database?.close();
  });

  const uploads = uploadDir(env);
  if (uploads.isDefault && env.NODE_ENV === 'production') {
    app.log.warn(
      { uploadDir: uploads.dir },
      "UPLOAD_DIR .env da yo'q — standart papka ishlatilmoqda (docs/DEPLOY.md)",
    );
  }
  app.addHook('onSend', async (req, reply) => {
    void reply.header('x-request-id', req.id);
  });

  await app.register(errorHandlerPlugin, { exposeInternal: env.NODE_ENV !== 'production' });
  await app.register(securityPlugin, { rateLimitMax: env.RATE_LIMIT_MAX });
  await app.register(cookie);
  await app.register(authPlugin, { tokens: new TokenService(authSecrets(env)) });

  // Obuna (docs/09 §3): SUSPENDED da 402 — barcha /api so'rovlar (istisnolardan tashqari).
  const database = options.database ?? null;
  const license =
    options.license !== undefined
      ? options.license
      : database
        ? new LicenseService(database, licenseSecret(env), {
            notifier: telegramVendorNotifier(env, (msg, meta) => {
              app.log.warn(meta ?? {}, msg);
            }),
            log: (msg, meta) => {
              app.log.error(meta ?? {}, msg);
            },
          })
        : null;
  await app.register(subscriptionPlugin, { license });

  // Swagger: productionda faqat ADMIN (docs/04), dev/test'da ochiq.
  const docsEnabled = env.DOCS_ENABLED ?? env.NODE_ENV !== 'production';
  if (docsEnabled) await app.register(docsPlugin, { adminOnly: env.NODE_ENV === 'production' });

  // Modullar (docs/01 §4: src/modules/*) — keyingi bosqichlarda qo'shiladi.
  await app.register(
    async (api) => {
      await api.register(healthRoutes);
      await api.register(authRoutes, {
        secureCookie: env.NODE_ENV === 'production',
        ...(options.loginThrottle ? { loginThrottle: options.loginThrottle } : {}),
      });
      await api.register(licenseRoutes);
      await api.register(catalogRoutes, {
        images:
          options.images ?? new ProductImageStore(uploads.dir, ProductImageStore.defaultMockDirs()),
      });
      await api.register(shopRoutes, {
        geo:
          options.geo !== undefined
            ? options.geo
            : database
              ? new GeoService(database.db, {
                  apiKey: env.YANDEX_GEOCODER_KEY,
                  dailyLimit: env.YANDEX_DAILY_LIMIT,
                  ...(env.YANDEX_GEOCODER_URL ? { baseUrl: env.YANDEX_GEOCODER_URL } : {}),
                })
              : null,
        photos: new ShopPhotoStore(uploads.dir),
      });
      const packedPhotos = new PackedPhotoStore(uploads.dir);
      const proofPhotos = new ProofPhotoStore(uploads.dir);
      const signatures = new SignatureStore(uploads.dir);
      await api.register(orderRoutes, { packedPhotos, proofPhotos, signatures });
      await api.register(warehouseRoutes, { packedPhotos });
      await api.register(dispatchRoutes);
      await api.register(staffRoutes, { avatars: new AvatarStore(uploads.dir) });
      await api.register(courierRoutes, { proofPhotos, signatures });
      await api.register(trackingRoutes);
    },
    { prefix: API_PREFIX },
  );

  return app;
}
