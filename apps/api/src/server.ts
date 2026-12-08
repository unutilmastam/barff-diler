/**
 * Kirish nuqtasi (bundle: dist/server.js).
 *   node server.js            — API serverni ishga tushiradi (Passenger shu holatda chaqiradi)
 *   node server.js migrate    — migratsiyalarni qo'llaydi (deploy'da)
 *   node server.js seed [--reset] — MOCK ma'lumotlar (productionda taqiqlangan)
 */
import { buildApp, loggerOptions } from './app';
import { loadEnv } from './config';
import { createDatabase } from './db/client';
import { runMigrations } from './db/migrate';
import { seed } from './db/seed';

const [command = 'start', ...args] = process.argv.slice(2);
const env = loadEnv();

function requireDbUrl(): string {
  if (!env.DATABASE_URL) {
    console.error('DATABASE_URL o‘rnatilmagan');
    process.exit(1);
  }
  return env.DATABASE_URL;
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
          ...(process.env.SEED_PASSWORD ? { password: process.env.SEED_PASSWORD } : {}),
        });
      } finally {
        await database.close();
      }
      return;
    }
    case 'start': {
      const database = env.DATABASE_URL ? createDatabase(env.DATABASE_URL) : null;
      const app = await buildApp({ env, database, logger: loggerOptions(env) });
      if (!database) app.log.warn('DATABASE_URL yo‘q — baza ulanmagan');
      const shutdown = (signal: string) => {
        app.log.info(`${signal} — to'xtatilmoqda`);
        void app.close().then(() => process.exit(0));
      };
      process.once('SIGTERM', () => {
        shutdown('SIGTERM');
      });
      process.once('SIGINT', () => {
        shutdown('SIGINT');
      });
      await app.listen({ port: env.PORT, host: env.HOST });
      return;
    }
    default:
      console.error(
        `Noma'lum buyruq: ${command}. Foydalanish: server.js [start|migrate|seed [--reset]]`,
      );
      process.exit(1);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
