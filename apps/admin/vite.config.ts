/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pushServiceWorker } from '../../packages/core/vite/push-sw.ts';
import { barffPwaOptions, bootShell, iosSplashLinks } from '../../packages/core/vite/pwa.ts';
import { zodSlim } from '../../packages/core/vite/zod-slim.ts';

// Ilova o'z papkasida ishlaydi: diler.barff.uz/admin/ — service worker faqat shu scope'ni boshqaradi.
const BASE = '/admin/';

// Sozlamalar sahifasidagi versiya: CI'da commit sha.
// BUILD_SHA — deploy.yml (workflow_run'da GITHUB_SHA boshqa commitni ko'rsatishi mumkin).
const BUILD_SHA = process.env.BUILD_SHA ?? process.env.GITHUB_SHA;
const APP_VERSION = BUILD_SHA ? `0.0.0+${BUILD_SHA.slice(0, 7)}` : 'dev';

export default defineConfig({
  base: BASE,
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  plugins: [
    zodSlim(),
    react(),
    tailwindcss(),
    pushServiceWorker(),
    VitePWA(
      barffPwaOptions({
        base: BASE,
        id: 'admin',
        name: 'BARFF Admin',
        orientation: 'any',
        shortcuts: [
          { name: 'Buyurtmalar', url: '/orders' },
          { name: 'Yetkazish', url: '/dispatch' },
          { name: 'Ombor', url: '/warehouse' },
        ],
      }),
    ),
    iosSplashLinks({ base: BASE, id: 'admin' }),
    bootShell({ base: BASE, id: 'admin', name: 'BARFF Admin' }),
  ],
  build: {
    // Barcha chunklar service worker'da oldindan keshlangan (workbox precache) — modulepreload
    // ro'yxati foyda bermaydi, lekin boshlang'ich JS'ni kattalashtiradi (docs/15 §C: ≤ 180 KB).
    modulePreload: false,
  },
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  test: {
    environment: 'jsdom',
    // CI runneri sekin: birinchi testda lazy sahifa sovuq transform qilinadi (5 s yetmaydi).
    testTimeout: 30_000,
    // B104: CI'da turbo hamma paketni parallel sinaydi (4 yadro, o'nlab worker) — kam worker
    // bilan har biri tezroq, lazy sahifa 10 s ichida chiziladi (tasodifiy qizil bo'lmaydi).
    ...(process.env.CI ? { maxWorkers: 2 } : {}),
    setupFiles: ['@barff/core/test/setup'],
  },
});
