/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Ilova o'z papkasida ishlaydi: diler.barff.uz/kuryer/ — service worker faqat shu scope'ni boshqaradi.
const BASE = '/kuryer/';

export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      scope: BASE,
      base: BASE,
      // Ikonkalar (PNG, @vite-pwa/assets-generator) — B16; docs/08 §2.
      includeManifestIcons: false,
      manifest: {
        id: BASE,
        name: 'BARFF Kuryer',
        short_name: 'BARFF Kuryer',
        start_url: `${BASE}?source=pwa`,
        scope: BASE,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F5F7F3',
        theme_color: '#2EB66A',
        lang: 'uz',
        icons: [],
      },
      workbox: {
        navigateFallback: `${BASE}index.html`,
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  server: {
    port: 5176,
    strictPort: true,
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  test: {
    environment: 'jsdom',
  },
});
