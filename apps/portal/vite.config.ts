/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// Portal: diler.barff.uz/ — statik, yengil sahifa (4 ta ilovaga havola). v2: /apply/ olib tashlandi.
export default defineConfig({
  base: '/',
  plugins: [tailwindcss()],
  server: {
    port: 5170,
    strictPort: true,
    proxy: { '/api': 'http://localhost:3000' },
  },
  test: {
    environment: 'node',
  },
});
