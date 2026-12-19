/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pushServiceWorker } from '../../packages/core/vite/push-sw.ts';
import { barffPwaOptions, bootShell, iosSplashLinks } from '../../packages/core/vite/pwa.ts';
import { zodSlim } from '../../packages/core/vite/zod-slim.ts';

/**
 * B87: admin ilovasida barcha ikonkalar 3D (mijoz tasdiqlagan namunalar) — `lucide-react` va
 * `@barff/ui` Icon.* importlari `src/icons3d` dagi 3D ikonkalarga almashadi. Faqat shu ilova
 * build'ida; boshqa 4 ilova va umumiy paketlar o'zgarmaydi. Har ikonka alohida (virtual) modul —
 * lucide kabi faqat ishlatilgan sahifa bo'lagiga tushadi. Ro'yxat: `node scripts/gen-icons3d.mjs`.
 */
type Icon3DRow = [file: string, kind: string, tone: string, body: string];
function icons3d(): Plugin {
  const dataFile = fileURLToPath(new URL('./src/icons3d/icons.gen.json', import.meta.url));
  const render = fileURLToPath(new URL('./src/icons3d/render.tsx', import.meta.url));
  const data = JSON.parse(readFileSync(dataFile, 'utf8')) as Record<
    'lucide' | 'barff',
    Record<string, Icon3DRow>
  >;
  const V = '\0icons3d:';
  const LUCIDE = `${V}lucide`;
  const barrel = (set: 'lucide' | 'barff') =>
    Object.keys(data[set])
      .map((n) => `export { ${n} } from '${V}${set}/${n}';`)
      .join('\n');
  return {
    name: 'barff-admin-icons3d',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === 'lucide-react' && importer !== LUCIDE) return LUCIDE;
      if (source.startsWith(V)) return source;
      return null;
    },
    load(id) {
      if (id === LUCIDE) {
        return {
          code: `export * from 'lucide-react';\n${barrel('lucide')}`,
          moduleSideEffects: false,
        };
      }
      if (id.replace(/\\/g, '/').endsWith('/packages/ui/src/icons/generated/index.ts')) {
        return { code: barrel('barff'), moduleSideEffects: false };
      }
      if (!id.startsWith(V)) return null;
      const [set, name] = id.slice(V.length).split('/') as ['lucide' | 'barff', string];
      const row = data[set][name];
      if (!row) return null;
      const [file, kind, tone, body] = row;
      return {
        moduleSideEffects: false,
        code: `import { mk } from ${JSON.stringify(render)};\nexport const ${name} = /* @__PURE__ */ mk(${JSON.stringify(file)}, ${JSON.stringify(kind)}, ${JSON.stringify(tone)}, ${JSON.stringify(body)});`,
      };
    },
  };
}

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
    // Testlarda (vitest) oddiy ikonkalar — 3D faqat ko'rinish, CI'da sovuq yuklanishni sekinlashtiradi.
    process.env.VITEST ? null : icons3d(),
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
    testTimeout: 20_000,
    setupFiles: ['@barff/core/test/setup'],
  },
});
