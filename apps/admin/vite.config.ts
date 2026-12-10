/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { PUSH_SW_FILE, pushServiceWorker } from '../../packages/core/vite/push-sw.ts';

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
    react(),
    tailwindcss(),
    pushServiceWorker(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      scope: BASE,
      base: BASE,
      // Ilovaning o'z ikonkasi (docs/08 §2): `node scripts/gen-app-icons.mjs` → public/icons.
      includeManifestIcons: true,
      includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon-180.png'],
      manifest: {
        id: BASE,
        name: 'BARFF Admin',
        short_name: 'BARFF Admin',
        start_url: `${BASE}?source=pwa`,
        scope: BASE,
        display: 'standalone',
        orientation: 'any',
        background_color: '#F4F4F6',
        theme_color: '#2F7656',
        lang: 'uz',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // B16: push → bildirishnoma, bosilsa buyurtma ochiladi.
        importScripts: [PUSH_SW_FILE],
        navigateFallback: `${BASE}index.html`,
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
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
    testTimeout: 20_000,
    setupFiles: ['@barff/core/test/setup'],
  },
});
