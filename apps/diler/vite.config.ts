/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pushServiceWorker } from '../../packages/core/vite/push-sw.ts';
import { barffPwaOptions, bootShell, iosSplashLinks } from '../../packages/core/vite/pwa.ts';
import { zodSlim } from '../../packages/core/vite/zod-slim.ts';

// Ilova o'z papkasida ishlaydi: diler.barff.uz/diler/ — service worker faqat shu scope'ni boshqaradi.
// v2 (docs/00 §2): eski /mijoz/ → /diler/ (301, portal .htaccess).
const BASE = '/diler/';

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
        id: 'diler',
        name: 'BARFF Agent',
        orientation: 'portrait',
        shortcuts: [
          { name: 'Yangi buyurtma', url: '/catalog' },
          { name: 'Buyurtmalarim', url: '/orders' },
          { name: 'Magazinlar', url: '/shops' },
        ],
      }),
    ),
    iosSplashLinks({ base: BASE, id: 'diler' }),
    bootShell({ base: BASE, id: 'diler', name: 'BARFF Agent' }),
  ],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  test: {
    environment: 'jsdom',
    // CI runneri sekin: birinchi testda lazy sahifa sovuq transform qilinadi (5 s yetmaydi).
    testTimeout: 20_000,
    setupFiles: ['@barff/core/test/setup'],
  },
});
