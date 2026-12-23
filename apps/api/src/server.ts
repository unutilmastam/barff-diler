/**
 * Kirish nuqtasi (bundle: dist/server.js; cPanel startup fayli — dist/app.cjs, u shuni yuklaydi).
 *   node server.js            — API serverni ishga tushiradi
 *   node server.js migrate    — migratsiyalarni qo'llaydi (deploy'da)
 *   node server.js seed [--reset] — MOCK ma'lumotlar (productionda taqiqlangan)
 *   node server.js create-admin <telefon> "<ism>" — birinchi ADMIN (vaqtinchalik parol)
 *   node server.js vendor:create --phone <telefon> [--name "<ism>"] — SMY (VENDOR), docs/09
 *   node server.js create-user --role AGENT|WAREHOUSE|COURIER|MANAGER --phone <telefon> --name "<ism>"
 *     [--vehicle "<mashina>"] — xodim (vaqtinchalik parol, birinchi kirishda almashtiriladi)
 *   node server.js license:remind — obuna eslatmalari (server o'zi ham soatiga bir tekshiradi)
 *   node server.js backup [--dir <papka>] [--keep <N>] — baza zaxirasi (cron: har kecha), docs/ZAXIRA.md
 *   node server.js backup:list [--dir <papka>] — mavjud zaxiralar
 *   node server.js restore <fayl.sql.gz> --yes — zaxiradan tiklash (avval joriy holat ham saqlanadi)
 */
import { realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp, loggerOptions } from './app';
import { backupDir, licenseSecret, loadEnv, uploadDir } from './config';
import { backupDatabase, listBackups, restoreDatabase } from './db/backup';
import { createDatabase } from './db/client';
import { createAdmin, createAdminInputSchema } from './db/create-admin';
import { CLI_USER_ROLES, createUser, createUserInputSchema, parseUserArgs } from './db/create-user';
import { createVendor, createVendorInputSchema, parseVendorArgs } from './db/create-vendor';
import { runMigrations } from './db/migrate';
import { autoBackupIfDue } from './modules/backup/service';
import { markSignal, startLifecycle } from './lib/lifecycle';
import { seed } from './db/seed';
import { listenTarget, loadEnvFileInto } from './lib/runtime';
import { telegramVendorNotifier } from './lib/vendor-telegram';
import { LicenseService } from './modules/license/service';
import { prunePositions, trackingTick } from './modules/tracking/service';
import { runNotifyReminders } from './modules/notify/reports';
import { generateVapidKeys } from './lib/web-push';

const selfPath = fileURLToPath(import.meta.url);

/**
 * `node server.js <buyruq>` — buyruq argv'dan. Passenger (yoki app.cjs) yuklaganda argv[1]
 * boshqa fayl bo'ladi — u holda doim `start`.
 */
function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(selfPath);
  } catch {
    return false;
  }
}

const [command = 'start', ...args] = isDirectRun() ? process.argv.slice(2) : [];

// Serverdagi maxfiy sozlamalar: ilova papkasidagi .env (repoga tushmaydi, docs/DEPLOY.md).
// BARFF_ENV_FILE — deploy paytida migratsiya boshqa papkadan ishga tushirilganda.
const envFile = process.env.BARFF_ENV_FILE ?? join(dirname(selfPath), '.env');
const envLoaded = loadEnvFileInto(envFile, process.env);
const env = loadEnv();

function requireDbUrl(): string {
  if (!env.DATABASE_URL) {
    console.error('DATABASE_URL o‘rnatilmagan');
    process.exit(1);
  }
  return env.DATABASE_URL;
}

/** `--nom qiymat` ko'rinishidagi argument. */
function argValue(name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main() {
  switch (command) {
    case 'migrate': {
      const database = createDatabase(requireDbUrl(), { connectionLimit: 1 });
      try {
        await runMigrations(database);
      } finally {
        await database.close();
      }
      return;
    }
    case 'seed': {
      const force = args.includes('--force');
      if (env.NODE_ENV === 'production' && !force) {
        console.error('Productionda seed taqiqlangan (MOCK ma’lumot). Majburan: seed --force');
        process.exit(1);
      }
      const database = createDatabase(requireDbUrl(), { connectionLimit: 1 });
      try {
        await seed(database, {
          reset: args.includes('--reset'),
          licenseSecret: licenseSecret(env),
          ...(process.env.SEED_PASSWORD ? { password: process.env.SEED_PASSWORD } : {}),
        });
      } finally {
        await database.close();
      }
      return;
    }
    case 'create-admin': {
      const [phone = '', ...nameParts] = args;
      const input = createAdminInputSchema.safeParse({ phone, fullName: nameParts.join(' ') });
      if (!input.success) {
        for (const issue of input.error.issues) console.error(`  - ${issue.message}`);
        console.error('Foydalanish: node server.js create-admin +998901234567 "Ism Familiya"');
        process.exitCode = 1;
        return;
      }
      const database = createDatabase(requireDbUrl(), { connectionLimit: 1 });
      try {
        const result = await createAdmin(database, input.data);
        if (!result.ok) {
          console.error(
            result.reason === 'ADMIN_EXISTS'
              ? 'Tizimda faol ADMIN bor — yangi xodimni Admin ilovasidan qo‘shing.'
              : 'Bu telefon raqami bilan foydalanuvchi allaqachon bor.',
          );
          process.exitCode = 1;
          return;
        }
        console.log(`ADMIN yaratildi: ${result.phone}`);
        console.log(`Vaqtinchalik parol: ${result.password}`);
        console.log(
          'Parolni hozir yozib oling — u qayta ko‘rsatilmaydi. Birinchi kirishda yangi parol so‘raladi.',
        );
      } finally {
        await database.close();
      }
      return;
    }
    case 'create-user': {
      const input = createUserInputSchema.safeParse(parseUserArgs(args));
      if (!input.success) {
        for (const issue of input.error.issues) console.error(`  - ${issue.message}`);
        console.error(
          `Foydalanish: node server.js create-user --role ${CLI_USER_ROLES.join('|')} --phone +998901234567 --name "Ism Familiya" [--vehicle "Damas 01A123BC"]`,
        );
        process.exitCode = 1;
        return;
      }
      const database = createDatabase(requireDbUrl(), { connectionLimit: 1 });
      try {
        const result = await createUser(database, input.data);
        if (!result.ok) {
          console.error('Bu telefon raqami bilan foydalanuvchi allaqachon bor.');
          process.exitCode = 1;
          return;
        }
        console.log(`${result.role} yaratildi: ${result.phone}`);
        console.log(`Vaqtinchalik parol: ${result.password}`);
        console.log(
          'Parolni hozir yozib oling — u qayta ko‘rsatilmaydi. Birinchi kirishda yangi parol so‘raladi.',
        );
      } finally {
        await database.close();
      }
      return;
    }
    case 'vendor:create': {
      const input = createVendorInputSchema.safeParse(parseVendorArgs(args));
      if (!input.success) {
        for (const issue of input.error.issues) console.error(`  - ${issue.message}`);
        console.error(
          'Foydalanish: node server.js vendor:create --phone +998901234567 [--name "Ism"]',
        );
        process.exitCode = 1;
        return;
      }
      const database = createDatabase(requireDbUrl(), { connectionLimit: 1 });
      try {
        const result = await createVendor(database, input.data);
        if (!result.ok) {
          console.error(
            result.reason === 'VENDOR_EXISTS'
              ? 'Tizimda faol VENDOR bor.'
              : 'Bu telefon raqami bilan foydalanuvchi allaqachon bor.',
          );
          process.exitCode = 1;
          return;
        }
        console.log(`VENDOR (SMY) yaratildi: ${result.phone}`);
        console.log(`Vaqtinchalik parol: ${result.password}`);
        console.log(
          'Parol qayta ko‘rsatilmaydi. SMY ilovasiga (/smy/) birinchi kirishda yangisi so‘raladi.',
        );
      } finally {
        await database.close();
      }
      return;
    }
    case 'vapid:generate': {
      // Web-push kalitlari (B16) — .env ga qo'shiladi; bir marta.
      const keys = generateVapidKeys();
      console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}\nVAPID_PRIVATE_KEY=${keys.privateKey}`);
      return;
    }
    case 'backup': {
      const dir = argValue('--dir') ?? backupDir(env);
      const keepArg = argValue('--keep');
      const keep = keepArg ? Number(keepArg) : env.BACKUP_KEEP;
      if (!Number.isInteger(keep) || keep < 1) {
        console.error('--keep musbat butun son bo‘lishi kerak');
        process.exit(1);
      }
      const r = await backupDatabase(requireDbUrl(), dir, { keep, uploadDir: uploadDir(env).dir });
      console.log(
        `Zaxira tayyor: ${r.file} (${String(r.tables)} jadval, ${String(r.rows)} qator, ${String(r.files)} rasm, ${(r.bytes / 1024).toFixed(0)} KB)`,
      );
      if (r.removed.length > 0) console.log(`Eski zaxiralar o‘chirildi: ${r.removed.join(', ')}`);
      return;
    }
    case 'backup:list': {
      const dir = argValue('--dir') ?? backupDir(env);
      const files = listBackups(dir);
      console.log(
        files.length > 0 ? files.map((f) => join(dir, f)).join('\n') : `Zaxira yo‘q: ${dir}`,
      );
      return;
    }
    case 'restore': {
      const file = args.find((a) => !a.startsWith('--'));
      if (!file || !args.includes('--yes')) {
        console.error(
          'Foydalanish: server.js restore <fayl.sql.gz> --yes\nDIQQAT: joriy baza zaxiradagi holatga qaytadi.',
        );
        process.exit(1);
      }
      const url = requireDbUrl();
      // Xato tiklashdan qaytish uchun — avval joriy holat.
      const uploads = uploadDir(env).dir;
      const safety = await backupDatabase(url, backupDir(env), {
        keep: Number.MAX_SAFE_INTEGER,
        uploadDir: uploads,
      });
      console.log(`Joriy holat saqlandi: ${safety.file}`);
      const r = await restoreDatabase(url, file, { uploadDir: uploads });
      console.log(
        `Tiklandi: ${file} (${String(r.statements)} buyruq, ${String(r.files)} rasm). Serverni qayta ishga tushiring.`,
      );
      return;
    }
    case 'license:remind': {
      const database = createDatabase(requireDbUrl(), { connectionLimit: 1 });
      try {
        const svc = new LicenseService(database, licenseSecret(env), {
          notifier: telegramVendorNotifier(env, (msg) => {
            console.warn(msg);
          }),
        });
        const sent = await svc.runReminders();
        const { status } = await svc.snapshot();
        console.log(
          `Obuna: ${status.state} (${status.daysLeft} kun). Eslatma: ${sent.join(', ') || 'yo‘q'}`,
        );
      } finally {
        await database.close();
      }
      return;
    }
    case 'start': {
      const database = env.DATABASE_URL ? createDatabase(env.DATABASE_URL) : null;
      const app = await buildApp({ env, database, logger: loggerOptions(env) });
      if (!database) app.log.warn('DATABASE_URL yo‘q — baza ulanmagan');
      if (envLoaded !== null) app.log.info(`.env: ${envLoaded} ta o'zgaruvchi yuklandi`);
      startLifecycle();
      // B104: ASOSIY TUZATISH. cPanel/LiteSpeed (lsnode) ulanishni o'zi boshqaradi — so'rovlar
      // orasida Node'da "faol" hech narsa qolmay (barcha taymerlar unref), jarayon o'zi `exit 0`
      // bilan chiqib ketardi (qora quti: ~40 s yashab). Keyingi so'rov 3–5 s sovuq startni kutardi
      // — ilova "qotardi". Bu taymer jarayonni doim tirik ushlaydi (SIGTERM'da process.exit).
      setInterval(() => undefined, 60_000);
      const shutdown = (signal: string) => {
        markSignal(signal);
        app.log.info(`${signal} — to'xtatilmoqda`);
        void app.close().then(() => process.exit(0));
      };
      // B104: kutilmagan xato (catch'siz promise) butun serverni o'chirmasin — Passenger
      // qayta yoqquncha ilova 3–5 s qotib qolardi. Xato jurnalga yoziladi, server ishlayveradi.
      process.on('unhandledRejection', (err: unknown) => {
        app.log.error({ err }, 'unhandledRejection');
      });
      process.once('SIGTERM', () => {
        shutdown('SIGTERM');
      });
      process.once('SIGINT', () => {
        shutdown('SIGINT');
      });
      await app.listen(listenTarget(env.PORT, env.HOST));
      // Obuna eslatmalari (docs/09 §4): soatiga bir; har biri bir marta yuboriladi.
      // Boshqa cron ishlari (B15+) SUSPENDED da to'xtaydi — obuna eslatmalari ishlayveradi.
      const license = app.license;
      if (license) {
        const tick = () => {
          license.runReminders().catch((err: unknown) => {
            app.log.error({ err }, 'obuna eslatmalari xatosi');
          });
        };
        setTimeout(tick, 30_000).unref();
        setInterval(tick, 60 * 60 * 1000).unref();
      }
      // B109: SMY Control bilan sinxronlash — har daqiqa tekshiriladi, 5 daqiqada bir yuboriladi
      // (tizim to'xtagan bo'lsa ham: SMY'da to'lov qayd etilsa shu yerda qayta ochiladi).
      const smy = app.smy;
      if (smy) {
        const smyTick = () => {
          smy.maybeSync().catch((err: unknown) => {
            app.log.error({ err }, 'SMY sinxronlash xatosi');
          });
        };
        // Hosting jarayonni 10–50 s da yopadi (SAVOLLAR 231) — darhol boshlanadi.
        setTimeout(smyTick, 1_000).unref();
        setInterval(smyTick, 60_000).unref();
      }
      // B94: kunlik zaxira — soatiga tekshiriladi, 24 soatda bir olinadi (baza + rasmlar).
      if (env.DATABASE_URL) {
        const backupCfg = {
          databaseUrl: env.DATABASE_URL,
          dir: backupDir(env),
          uploadDir: uploadDir(env).dir,
          keep: env.BACKUP_KEEP,
        };
        const backupTick = () => {
          autoBackupIfDue(backupCfg)
            .then((r) => {
              if (r) app.log.info(`Kunlik zaxira: ${r.name} (${String(r.bytes)} bayt)`);
            })
            .catch((err: unknown) => {
              app.log.error({ err }, 'kunlik zaxira xatosi');
            });
        };
        setTimeout(backupTick, 120_000).unref();
        setInterval(backupTick, 60 * 60 * 1000).unref();
      }
      // Jonli kuzatuv (B15): har daqiqa "signal yo'q"; kuniga bir — eski nuqtalarni tozalash.
      if (database) {
        let lastPrune = 0;
        const trackTick = async () => {
          if (license && (await license.snapshot()).status.state === 'SUSPENDED') return;
          await trackingTick(database.db);
          if (Date.now() - lastPrune > 24 * 60 * 60 * 1000) {
            lastPrune = Date.now();
            const removed = await prunePositions(database.db);
            if (removed > 0) app.log.info(`positions: ${String(removed)} ta eski nuqta o'chirildi`);
          }
        };
        setInterval(() => {
          trackTick().catch((err: unknown) => {
            app.log.error({ err }, 'kuzatuv tick xatosi');
          });
        }, 60_000).unref();
        // Bildirishnomalar (B16): eslatmalar har daqiqa, navbat har 10 s. cPanel cron
        // (/api/v1/cron/tick) — jarayon uxlab qolsa ham ishlashi uchun (docs/DEPLOY.md).
        const notify = app.notify;
        if (notify) {
          setInterval(() => {
            void (async () => {
              if (license && (await license.snapshot()).status.state === 'SUSPENDED') return;
              await runNotifyReminders(database.db);
            })().catch((err: unknown) => {
              app.log.error({ err }, 'eslatmalar xatosi');
            });
          }, 60_000).unref();
          setInterval(() => {
            notify.dispatcher.run().catch((err: unknown) => {
              app.log.error({ err }, 'bildirishnoma yuborish xatosi');
            });
          }, 10_000).unref();
        }
      }
      return;
    }
    default:
      console.error(
        `Noma'lum buyruq: ${command}. Foydalanish: server.js [start|migrate|seed [--reset]|create-admin <telefon> "<ism>"|vendor:create --phone <telefon>|create-user --role <rol> --phone <telefon> --name "<ism>"|license:remind|vapid:generate|backup|backup:list|restore]`,
      );
      process.exit(1);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
