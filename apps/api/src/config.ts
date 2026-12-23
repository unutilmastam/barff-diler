import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

declare const __APP_VERSION__: string | undefined;

/** Build paytida esbuild `define` orqali (package versiyasi + git sha). */
export const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    /** Port raqami yoki Passenger bergan unix socket yo'li (lib/runtime.ts listenTarget). */
    PORT: z
      .string()
      .trim()
      .regex(/^(\d{1,5}|[/\\].+)$/, 'port raqami yoki socket yo‘li')
      .default('3000'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
    APP_URL: z.url().default('http://localhost:5173'),
    DATABASE_URL: z
      .string()
      .regex(/^mysql:\/\//, 'DATABASE_URL mysql:// bilan boshlanishi kerak')
      .optional(),
    /** Swagger /api/docs. B04 da ADMIN roli bilan himoyalanadi; hozircha productionda o'chiq. */
    DOCS_ENABLED: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === 'true')),
    /** Proxy (Passenger/Apache) ortida — X-Forwarded-For ishonchli. */
    // B66: 'true' — faqat bitta (bizning) proksiga ishoniladi (app.ts: hop 0), X-Forwarded-For
    // boshidagi soxta qiymatlar hisobga olinmaydi.
    TRUST_PROXY: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
    /**
     * Yuklangan fayllar (mahsulot rasmlari) — veb ildiz va ilova papkasidan TASHQARIDA
     * (deploy ilova papkasini almashtiradi). Berilmasa: production — `~/barff-diler-uploads`
     * (ogohlantirish bilan, API ishdan to'xtamaydi), dev/test — `<cwd>/.uploads`. Qarang: uploadDir().
     */
    UPLOAD_DIR: z.string().trim().min(1).optional(),
    /** Zaxira nusxalar papkasi (B20, docs/ZAXIRA.md). */
    BACKUP_DIR: z.string().trim().min(1).optional(),
    /** Nechta eng yangi zaxira saqlanadi. */
    BACKUP_KEEP: z.coerce.number().int().min(1).max(365).default(2),
    /** B99: hosting tarifidagi disk hajmi (MB) — `quota` buyrug'i ishlamasa SMY Control shuni ko'rsatadi. */
    HOSTING_DISK_LIMIT_MB: z.coerce.number().int().min(1).max(10_000_000).optional(),
    // B111: tarif RAM chegarasi (MB) — hosting cgroup'ni ko'rsatmasa SMY'da shu chiqadi.
    HOSTING_RAM_LIMIT_MB: z.coerce.number().int().min(1).max(10_000_000).optional(),
    /**
     * Obuna imzosi (HMAC-SHA256, docs/09 §3). Faqat serverdagi .env da; productionda majburiy.
     * O'zgartirilsa — eski imzo mos kelmaydi va tizim to'xtaydi (VENDOR uzaytirib qayta imzolaydi).
     */
    LICENSE_SECRET: z.string().min(32, 'kamida 32 belgi').optional(),
    /**
     * B109: SMY Control ulanishi (docs/PROTOKOL — SMY omborida). To'rttasi birga beriladi; biri
     * yo'q yoki noto'g'ri bo'lsa ulagich o'chadi (server to'xtamaydi — ogohlantirish jurnalda).
     */
    SMY_URL: z.string().trim().optional(),
    SMY_PROJECT: z.string().trim().optional(),
    SMY_PUBLIC_KEY: z.string().trim().optional(),
    SMY_CONNECT_KEY: z.string().trim().optional(),
    /** ITcoDe (VENDOR) alohida boti — obuna xabarlari (docs/12 §VENDOR). Ixtiyoriy. */
    VENDOR_BOT_TOKEN: z
      .string()
      .regex(/^\d+:[\w-]{20,}$/, 'Telegram bot tokeni')
      .optional(),
    VENDOR_TELEGRAM_CHAT_ID: z
      .string()
      .regex(/^-?\d+$/, 'chat id — raqam')
      .optional(),
    /**
     * Yandex Geocoder HTTP API kaliti (docs/13 §7.1) — faqat serverda, brauzerga chiqmaydi.
     * Yo'q bo'lsa geokoder o'chiq: AddressPicker qo'lda rejimda ishlaydi.
     */
    YANDEX_GEOCODER_KEY: z.string().trim().min(10).optional(),
    /** Bepul kalitning kunlik limiti (Yandex kabinetida ko'rinadi). 100% da geokoder to'xtaydi. */
    YANDEX_DAILY_LIMIT: z.coerce.number().int().min(0).default(1000),
    /** Testlar/proksi uchun geokoder manzili. */
    YANDEX_GEOCODER_URL: z.url().optional(),
    /**
     * Zaxira geokoder (OpenStreetMap Nominatim, kalitsiz) — Yandex kaliti yo'q yoki limit
     * tugaganda manzil baribir aniqlanadi (#132). `off` — o'chirish.
     */
    GEO_FALLBACK_URL: z.union([z.url(), z.literal('off')]).optional(),
    /** Telegram bot tokeni shifri (AES-256-GCM, docs/12 §4). Yo'q bo'lsa bot ulanmaydi. */
    SETTINGS_ENCRYPTION_KEY: z.string().min(32, 'kamida 32 belgi').optional(),
    /** cPanel cron → `/api/v1/cron/tick` (`X-Cron-Key`). Yo'q bo'lsa endpoint o'chiq. */
    CRON_KEY: z.string().min(16, 'kamida 16 belgi').optional(),
    /** Web-push VAPID juftligi (base64url, P-256). Yo'q bo'lsa push o'chiq — ilova ichida ko'rinadi. */
    VAPID_PUBLIC_KEY: z
      .string()
      .regex(/^[\w-]{86,88}$/, 'base64url (65 bayt)')
      .optional(),
    VAPID_PRIVATE_KEY: z
      .string()
      .regex(/^[\w-]{42,44}$/, 'base64url (32 bayt)')
      .optional(),
    VAPID_SUBJECT: z
      .string()
      .regex(/^(mailto:|https:\/\/)/, 'mailto: yoki https://')
      .default('mailto:admin@barff.uz'),
    /** Testlar uchun: Telegram Bot API manzili. */
    TELEGRAM_API_URL: z.url().default('https://api.telegram.org'),
    /**
     * B25: Agent/Ombor/Kuryer kirishida maxfiy kod (docs/16 §6). Berilmasa — production'da
     * yoqilgan, dev/test'da o'chiq (eski testlar va lokal ishlash uchun). `accessCodeRequired()`.
     */
    ACCESS_CODE_REQUIRED: z.enum(['true', 'false']).optional(),
    /** Access JWT imzosi (HS256). Productionda majburiy, kamida 32 belgi. */
    JWT_ACCESS_SECRET: z.string().min(32, 'kamida 32 belgi').optional(),
    /** Refresh token xeshi uchun HMAC kaliti. Productionda majburiy, kamida 32 belgi. */
    JWT_REFRESH_SECRET: z.string().min(32, 'kamida 32 belgi').optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.DATABASE_URL) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL'], message: 'productionda majburiy' });
    }
    if (env.NODE_ENV === 'production') {
      for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'LICENSE_SECRET'] as const) {
        if (!env[key])
          ctx.addIssue({ code: 'custom', path: [key], message: 'productionda majburiy' });
      }
      if (env.JWT_ACCESS_SECRET && env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_REFRESH_SECRET'],
          message: 'access kalitidan farq qilsin',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Zaxira papkasi: BACKUP_DIR yoki uy papkasidagi `barff-diler-backups` (deploy almashtirmaydi). */
export function backupDir(env: Env, cwd = process.cwd()): string {
  if (env.BACKUP_DIR) return env.BACKUP_DIR;
  return env.NODE_ENV === 'production'
    ? join(homedir(), 'barff-diler-backups')
    : join(cwd, '.backups');
}

/** Productionda UPLOAD_DIR berilmaganda — deploy almashtirmaydigan uy papkasi. */
export const DEFAULT_PROD_UPLOAD_DIR = join(homedir(), 'barff-diler-uploads');

/** Yuklangan fayllar papkasi va u standart qiymatdan olinganmi (ogohlantirish uchun). */
export function uploadDir(env: Env, cwd = process.cwd()): { dir: string; isDefault: boolean } {
  if (env.UPLOAD_DIR) return { dir: env.UPLOAD_DIR, isDefault: false };
  return {
    dir: env.NODE_ENV === 'production' ? DEFAULT_PROD_UPLOAD_DIR : join(cwd, '.uploads'),
    isDefault: true,
  };
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Muhit o'zgaruvchilari noto'g'ri:\n${lines.join('\n')}`);
  }
  return parsed.data;
}

/** Faqat dev/test uchun kalitlar — productionda loadEnv ularsiz ishga tushmaydi. */
const DEV_ACCESS_SECRET = 'dev-only-access-secret-not-for-production-use';
const DEV_REFRESH_SECRET = 'dev-only-refresh-secret-not-for-production-use';

export function authSecrets(env: Env): { access: string; refresh: string } {
  return {
    access: env.JWT_ACCESS_SECRET ?? DEV_ACCESS_SECRET,
    refresh: env.JWT_REFRESH_SECRET ?? DEV_REFRESH_SECRET,
  };
}

/** B25: maxfiy kod talabi (standart: faqat production). */
export function accessCodeRequired(env: Env): boolean {
  return env.ACCESS_CODE_REQUIRED
    ? env.ACCESS_CODE_REQUIRED === 'true'
    : env.NODE_ENV === 'production';
}

/** Faqat dev/test (seed va testlar shu kalit bilan imzolaydi). */
export const DEV_LICENSE_SECRET = 'dev-only-license-secret-not-for-production-use';

/** Obuna imzo kaliti (productionda loadEnv usiz ishga tushmaydi). */
export function licenseSecret(env: Env): string {
  return env.LICENSE_SECRET ?? DEV_LICENSE_SECRET;
}

/** Faqat dev/test: Telegram tokeni shifri. */
const DEV_SETTINGS_KEY = 'dev-only-settings-key-not-for-production-use';

/**
 * Sozlamalardagi sirlar (Telegram tokeni, VAPID yopiq kaliti) shifri.
 * `SETTINGS_ENCRYPTION_KEY` berilmasa productionda JWT_ACCESS_SECRET dan alohida domen
 * bilan hosil qilinadi — server qo'shimcha `.env` sozlamasisiz ishlaydi (#131).
 * Eslatma: JWT kaliti almashtirilsa, Telegram botni qayta ulash kerak bo'ladi.
 */
export function settingsKey(env: Env): string | null {
  if (env.SETTINGS_ENCRYPTION_KEY) return env.SETTINGS_ENCRYPTION_KEY;
  if (env.NODE_ENV !== 'production') return DEV_SETTINGS_KEY;
  return env.JWT_ACCESS_SECRET ? `barff-settings-v1:${env.JWT_ACCESS_SECRET}` : null;
}
