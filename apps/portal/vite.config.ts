/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Portal: diler.barff.uz/ (statik, yengil) va /apply/ (React — ariza formasi).
export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        apply: resolve(import.meta.dirname, 'apply/index.html'),
      },
    },
  },
  server: {
    port: 5170,
    strictPort: true,
    proxy: { '/api': 'http://localhost:3000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['@barff/core/test/setup'],
  },
});
