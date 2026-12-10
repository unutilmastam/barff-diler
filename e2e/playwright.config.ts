import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4310);

/**
 * Brauzer testlari (B06: SmyMark hech narsani to'smaydi). Ishga tushirish:
 * `pnpm build && scripts/assemble-web.sh deploy/web && pnpm e2e`. CI: .github/workflows/ci.yml.
 * Lokal Chromium boshqa joyda bo'lsa — PW_CHROMIUM_PATH.
 */
export default defineConfig({
  testDir: 'tests',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    serviceWorkers: 'block',
    timezoneId: 'Asia/Tashkent',
    locale: 'uz-UZ',
    launchOptions: process.env.PW_CHROMIUM_PATH
      ? { executablePath: process.env.PW_CHROMIUM_PATH }
      : {},
  },
  projects: [
    { name: 'default', testIgnore: /-perf\.spec\.ts$/ },
    // B20: to'liq oqim — haqiqiy API + MySQL (E2E_API_URL). Bitta baza: ketma-ket.
    ...(process.env.E2E_API_URL
      ? [
          {
            name: 'fullstack',
            testDir: 'tests-full',
            fullyParallel: false,
            retries: 0,
            timeout: 120_000,
          },
        ]
      : []),
    // Tezlik o'lchovlari (CPU ×4) — boshqa testlar tugagach, yolg'iz: parallel yuk natijani buzadi.
    {
      name: 'perf',
      testMatch: /-perf\.spec\.ts$/,
      dependencies: ['default'],
      fullyParallel: false,
    },
  ],
  webServer: {
    command: 'node --experimental-strip-types serve.ts',
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    stdout: 'ignore',
  },
});
