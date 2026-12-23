import { setupRoutes } from './modules/setup/routes';
import { backupRoutes } from './modules/backup/routes';
import { AppError } from './lib/errors';
import { RegionService } from './modules/license/region';
import { SmyConnector, smyConfig } from './modules/smy/connector';
import { regionPlugin } from './plugins/region';
import { autoBackupIfDue, isRestoring } from './modules/backup/service';
import cookie from '@fastify/cookie';
import { API_PREFIX } from '@barff/shared';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import {
  accessCodeRequired,
  authSecrets,
  backupDir,
  licenseSecret,
  loadEnv,
  settingsKey,
  uploadDir,
  type Env,
} from './config';
import type { Database } from './db/client';
import {
  PackedPhotoStore,
  ProductImageStore,
  AvatarStore,
  ExpenseReceiptStore,
  ProofPhotoStore,
  ShopPhotoStore,
  SignatureStore,
} from './lib/files';
import { normalizeApiUrl } from './lib/runtime';
import { TokenService } from './lib/tokens';
import type { RateGuard } from './lib/throttle';
import { passwordResetRoutes } from './modules/auth/password-reset';
import { passkeyRoutes } from './modules/auth/passkey';
import { authRoutes } from './modules/auth/routes';
import { mailRoutes } from './modules/mail/routes';
import { MailService, type MailSend } from './modules/mail/service';
import { catalogRoutes } from './modules/catalog/routes';
import { GeoService } from './modules/geo/service';
import { boardRoutes } from './modules/board/routes';
import { financeRoutes } from './modules/finance/routes';
import { licenseRoutes } from './modules/license/routes';
import { systemRoutes } from './modules/license/system';
import { warehouseRoutes } from './modules/warehouse/routes';
import { courierRoutes } from './modules/courier/routes';
import { trackingRoutes } from './modules/tracking/routes';
import { dispatchRoutes } from './modules/dispatch/routes';
import { staffRoutes } from './modules/staff/routes';
import { chatRoutes } from './modules/chat/routes';
import { debtRoutes } from './modules/debts/routes';
import { invoiceRoutes } from './modules/invoices/routes';
import { analyticsRoutes } from './modules/analytics/routes';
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
import { SecretBox } from './lib/secret-box';
import { httpTelegram, type TelegramCall } from './lib/telegram-api';
import { WebPushSender, type PushFetch } from './lib/web-push';
import { TelegramBotService } from './modules/notify/bot';
import { NotifyDispatcher } from './modules/notify/dispatcher';
import { onNotifyQueued, setNotifyAppUrl } from './modules/notify/hub';
import { loadOrCreateVapid } from './modules/notify/vapid-store';
import { DEFAULT_NOMINATIM_URL } from './modules/geo/nominatim';
import { runNotifyReminders } from './modules/notify/reports';
import { notifyRoutes } from './modules/notify/routes';
import { trackingTick } from './modules/tracking/service';

export interface BuildAppOptions {
  env?: Env;
  database?: Database | null;
  logger?: FastifyServerOptions['logger'];
  /** Testlar uchun: login throttle'ni almashtirish. */
  loginThrottle?: RateGuard;
  /** Mahsulot rasmlari ombori (testlarda vaqtinchalik papka). */
  images?: ProductImageStore;
  /** Geokoder (testlarda soxta fetch bilan). Standart — baza bo'lsa env bo'yicha yaratiladi. */
  geo?: GeoService | null;
  /** Obuna xizmati (testlarda soxta vaqt/xabarchi bilan). Standart — baza bo'lsa yaratiladi. */
  license?: LicenseService | null;
  /** B95: davlat cheklovi (testlarda production rejimi bilan). */
  region?: RegionService | null;
  /** B109: SMY Control ulagichi (testlarda soxta fetch bilan). Standart — SMY_* .env dan. */
  smy?: SmyConnector | null;
  /** Testlar: soxta Telegram Bot API va push xizmati. */
  telegramCall?: TelegramCall;
  pushFetch?: PushFetch;
  /** Testlar: navbatni avtomatik yubormaslik (dispetcher qo'lda chaqiriladi). */
  autoDispatch?: boolean;
  /** Testlar: chat cheklovi (1/s) kutishini almashtirish. */
  dispatchSleep?: (ms: number) => Promise<void>;
  /** Testlar (B20 xavfsizlik): har bir marshrut ro'yxatga olinganda chaqiriladi. */
  onRoute?: (route: { method: string | string[]; url: string }) => void;
  /** Testlar (B61): soxta SMTP — yuborilgan xatlar ushlab qolinadi. */
  mailSend?: MailSend;
  /** Testlar (B61): parol tiklash cheklovi. */
  resetThrottle?: RateGuard;
}

declare module 'fastify' {
  interface FastifyInstance {
    /** Bildirishnoma yuboruvchi va bot (baza bo'lsa). */
    notify: { dispatcher: NotifyDispatcher; bot: TelegramBotService } | null;
    /** B109: SMY Control ulagichi (sozlanmagan bo'lsa null). */
    smy: SmyConnector | null;
  }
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
    // B66: faqat eng yaqin (bizning) proksi — req.ip = X-Forwarded-For OXIRGI qiymati.
    trustProxy: env.TRUST_PROXY ? (_addr: string, hop: number) => hop === 0 : false,
    genReqId: (req) => {
      const h = req.headers['x-request-id'];
      return typeof h === 'string' && /^[\w-]{8,64}$/.test(h) ? h : randomUUID();
    },
    bodyLimit: 1024 * 1024,
    // Passenger `/api` prefiksini olib tashlasa ham yo'llar ishlaydi (docs/DEPLOY.md).
    rewriteUrl: (req) => normalizeApiUrl(req.url ?? '/'),
  }).withTypeProvider<ZodTypeProvider>();

  const onRoute = options.onRoute;
  if (onRoute) {
    app.addHook('onRoute', (r) => {
      onRoute({ method: r.method, url: r.url });
    });
  }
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
  // B94: zaxiradan tiklash paytida baza yarim holatda — hech kim yozmasin/o'qimasin.
  app.addHook('onRequest', (req, _reply, done) => {
    if (isRestoring() && !req.url.endsWith('/health')) {
      done(AppError.serviceUnavailable('Ma’lumotlar zaxiradan tiklanmoqda — bir daqiqadan keyin'));
      return;
    }
    done();
  });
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
  // B95: davlat/domen cheklovi (SMY Control boshqaradi; VENDOR hech qachon bloklanmaydi).
  const region =
    options.region !== undefined
      ? options.region
      : database
        ? new RegionService(database.db, { production: env.NODE_ENV === 'production' })
        : null;
  await app.register(regionPlugin, { region });

  // B109: SMY Control ulagichi (SMY_* .env da bo'lsa). Chala sozlama serverni to'xtatmaydi.
  let smy: SmyConnector | null = null;
  if (options.smy !== undefined) {
    smy = options.smy;
  } else if (database && license) {
    const { config, problem } = smyConfig(env);
    if (problem) app.log.warn(`SMY Control ulagichi o'chiq: ${problem}`);
    if (config) {
      smy = new SmyConnector(config, {
        database,
        license,
        region,
        system: {
          uploadDir: uploadDir(env).dir,
          backupDir: backupDir(env),
          diskLimitMb: env.HOSTING_DISK_LIMIT_MB ?? null,
        },
        log: (msg, meta) => {
          app.log.warn(meta ?? {}, msg);
        },
      });
    }
  }
  app.decorate('smy', smy);
  if (smy) {
    // Obuna va SMY sozlamalari endi SMY Control'da — bu yerdagi eski VENDOR tahrirlash yopiq.
    const managedBy = smy.config.url;
    app.addHook('onRequest', (req, _reply, done) => {
      if (
        req.method === 'GET' ||
        req.method === 'HEAD' ||
        !req.url.startsWith(`${API_PREFIX}/vendor/`)
      ) {
        done();
        return;
      }
      done(
        AppError.conflict(`Bu sozlama endi SMY Control (${managedBy}) orqali boshqariladi`, {
          reason: 'SMY_MANAGED',
        }),
      );
    });
  }

  // Bildirishnomalar va Telegram bot (B16).
  setNotifyAppUrl(env.APP_URL);
  const secretKey = settingsKey(env);
  const box = secretKey ? new SecretBox(secretKey) : null;
  const mail = database ? new MailService(database.db, box, options.mailSend) : null;
  const call = options.telegramCall ?? httpTelegram(env.TELEGRAM_API_URL);
  let vapid =
    env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
      ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY }
      : null;
  if (!vapid && database && box && env.NODE_ENV !== 'test') {
    // `.env` da kalit yo'q — bazadan olinadi yoki bir marta yaratiladi (#131).
    try {
      vapid = await loadOrCreateVapid(database.db, box);
    } catch (err) {
      app.log.error({ err }, 'VAPID kalitlarini bazadan olib bo‘lmadi — push o‘chiq');
    }
  }
  const push = vapid
    ? new WebPushSender({ ...vapid, subject: env.VAPID_SUBJECT }, options.pushFetch)
    : null;
  const notify = database
    ? {
        dispatcher: new NotifyDispatcher(database.db, {
          push,
          call,
          box,
          ...(options.dispatchSleep ? { sleep: options.dispatchSleep } : {}),
          log: (msg, meta) => {
            app.log.warn(meta ?? {}, msg);
          },
        }),
        bot: new TelegramBotService(database.db, {
          call,
          box,
          suspended: async () =>
            license ? (await license.snapshot()).status.state === 'SUSPENDED' : false,
          log: (msg, meta) => {
            app.log.warn(meta ?? {}, msg);
          },
        }),
      }
    : null;
  app.decorate('notify', notify);
  if (notify && options.autoDispatch !== false && env.NODE_ENV !== 'test') {
    // Yangi yozuv — 1,5 s dan keyin yuborish (tranzaksiya yopilgan bo'ladi).
    let timer: NodeJS.Timeout | null = null;
    onNotifyQueued(() => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        notify.dispatcher.run().catch((err: unknown) => {
          app.log.error({ err }, 'bildirishnoma yuborish xatosi');
        });
      }, 1500);
      timer.unref();
    });
    app.addHook('onClose', (_app, next) => {
      onNotifyQueued(null);
      if (timer) clearTimeout(timer);
      next();
    });
  }
  const cronTick = notify
    ? async () => {
        const out: Record<string, unknown> = {};
        // B109: SMY birinchi — tizim to'xtagan bo'lsa ham (to'lov qayd etilsa shu yerda ochiladi).
        if (smy) out.smy = await smy.maybeSync();
        if (license) out.license = await license.runReminders();
        if (license && (await license.snapshot()).status.state === 'SUSPENDED') {
          out.suspended = true;
          return out;
        }
        if (database) {
          out.reminders = await runNotifyReminders(database.db);
          await trackingTick(database.db);
        }
        out.dispatch = await notify.dispatcher.run();
        // B94: kunlik zaxira (jarayon uxlab qolsa ham cron orqali). B104: so'rov kutmaydi —
        // og'ir ish fonda (cron so'rovi uzilsa zaxira ham uzilmasin), faqat tunda.
        if (env.DATABASE_URL) {
          void autoBackupIfDue({
            databaseUrl: env.DATABASE_URL,
            dir: backupDir(env),
            uploadDir: uploads.dir,
            keep: env.BACKUP_KEEP,
          })
            .then((b) => {
              if (b) app.log.info(`Kunlik zaxira: ${b.name}`);
            })
            .catch((err: unknown) => {
              app.log.error({ err }, 'kunlik zaxira xatosi');
            });
        }
        return out;
      }
    : null;

  // Swagger: productionda faqat ADMIN (docs/04), dev/test'da ochiq.
  const docsEnabled = env.DOCS_ENABLED ?? env.NODE_ENV !== 'production';
  if (docsEnabled) await app.register(docsPlugin, { adminOnly: env.NODE_ENV === 'production' });

  // Modullar (docs/01 §4: src/modules/*) — keyingi bosqichlarda qo'shiladi.
  await app.register(
    async (api) => {
      await api.register(healthRoutes);
      await api.register(authRoutes, {
        secureCookie: env.NODE_ENV === 'production',
        accessCodeRequired: accessCodeRequired(env),
        avatars: new AvatarStore(uploads.dir),
        ...(options.loginThrottle ? { loginThrottle: options.loginThrottle } : {}),
      });
      await api.register(passkeyRoutes, {
        secureCookie: env.NODE_ENV === 'production',
        production: env.NODE_ENV === 'production',
        appUrl: env.APP_URL,
      });
      await api.register(passwordResetRoutes, {
        mail,
        appUrl: env.APP_URL,
        ...(options.resetThrottle ? { throttle: options.resetThrottle } : {}),
      });
      await api.register(mailRoutes, { mail });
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
                  fallback:
                    env.NODE_ENV === 'test' || env.GEO_FALLBACK_URL === 'off'
                      ? null
                      : {
                          baseUrl: env.GEO_FALLBACK_URL ?? DEFAULT_NOMINATIM_URL,
                          userAgent: `BARFF-Diler/1.0 (+${env.APP_URL})`,
                        },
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
      await api.register(financeRoutes, { receipts: new ExpenseReceiptStore(uploads.dir) });
      await api.register(boardRoutes);
      await api.register(chatRoutes);
      await api.register(debtRoutes);
      await api.register(invoiceRoutes);
      await api.register(analyticsRoutes);
      await api.register(notifyRoutes, {
        bot: notify?.bot ?? null,
        dispatcher: notify?.dispatcher ?? null,
        push,
        cronKey: env.CRON_KEY ?? null,
        cronTick,
      });
      await api.register(setupRoutes, {
        databaseUrl: env.DATABASE_URL ?? null,
        backupDir: backupDir(env),
        uploadDir: uploads.dir,
      });
      await api.register(backupRoutes, {
        databaseUrl: env.DATABASE_URL ?? null,
        dir: backupDir(env),
        uploadDir: uploads.dir,
        keep: env.BACKUP_KEEP,
      });
      await api.register(systemRoutes, {
        uploadDir: uploads.dir,
        backupDir: backupDir(env),
        diskLimitMb: env.HOSTING_DISK_LIMIT_MB ?? null,
      });
    },
    { prefix: API_PREFIX },
  );

  return app;
}
