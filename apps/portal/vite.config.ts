/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { zodSlim } from '../../packages/core/vite/zod-slim.ts';

// Portal: diler.barff.uz/ — statik, yengil sahifa (4 ta ilovaga havola). v2: /apply/ olib tashlandi.
export default defineConfig({
  base: '/',
  plugins: [zodSlim(), tailwindcss()],
  // /c/<code> — ommaviy chek sahifasi (docs/14 §4).
  build: {
    rolldownOptions: {
      input: { main: 'index.html', receipt: 'c/index.html' },
    },
  },
  server: {
    port: 5170,
    strictPort: true,
    proxy: { '/api': 'http://localhost:3000' },
  },
  test: {
    environment: 'node',
  },
});
