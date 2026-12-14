import type { HtmlTagDescriptor, Plugin } from 'vite';
import { SPLASH_BG, splashEntries, splashMedia } from './splash.ts';
import { PUSH_SW_FILE } from './push-sw.ts';

export interface BarffPwaInput {
  /** Ilova papkasi: `/diler/`. */
  base: string;
  /** `packages/shared` APPS id. */
  id: 'diler' | 'admin' | 'ombor' | 'kuryer' | 'smy';
  name: string;
  /** docs/08 §2: Agent, Kuryer, SMY — portret; Admin, Ombor — iPad albom ham. */
  orientation: 'portrait' | 'any';
  /** Bosh ekran ikonkasini uzoq bosganda chiqadigan tezkor bandlar. */
  shortcuts?: readonly { name: string; url: string }[];
}

/**
 * vite-plugin-pwa sozlamasi — 5 ilovada bir xil (docs/08 §2, §5, docs/15 §C.9):
 * - `prompt`: yangi versiya avtomatik qo'yilmaydi, "Yangilash" toast (core/pwa/update.ts);
 * - ilova qobig'i precache (CacheFirst), mahsulot rasmlari — CacheFirst, katalog API —
 *   NetworkFirst (3 s) + keshdan zaxira; boshqa API keshlanmaydi (shaxsiy ma'lumot).
 */
export function barffPwaOptions(p: BarffPwaInput) {
  return {
    registerType: 'prompt' as const,
    // Ro'yxatdan o'tkazish — ilovaning main.tsx (virtual:pwa-register, toast bilan).
    injectRegister: false as const,
    scope: p.base,
    base: p.base,
    includeManifestIcons: true,
    includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon-180.png'],
    manifest: {
      id: p.base,
      name: p.name,
      short_name: p.name,
      description: p.name,
      start_url: `${p.base}?source=pwa`,
      scope: p.base,
      display: 'standalone' as const,
      orientation: p.orientation,
      background_color: SPLASH_BG.light,
      theme_color: '#178236',
      lang: 'uz',
      dir: 'ltr' as const,
      categories: ['business', 'productivity'],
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
      ...(p.shortcuts?.length
        ? {
            shortcuts: p.shortcuts.map((s) => ({
              name: s.name,
              short_name: s.name,
              url: `${p.base}${s.url.replace(/^\//, '')}`,
              icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
            })),
          }
        : {}),
    },
    workbox: {
      // B16: push → bildirishnoma, bosilsa buyurtma ochiladi.
      importScripts: [PUSH_SW_FILE],
      navigateFallback: `${p.base}index.html`,
      navigateFallbackDenylist: [/^\/api\//],
      // Splash rasmlar precache qilinmaydi (iOS o'zi bir marta oladi).
      globIgnores: ['splash/**'],
      cleanupOutdatedCaches: true,
      runtimeCaching: [
        {
          // Mahsulot/magazin rasmlari: o'zgarmas kalit (har yuklashda yangi nom).
          urlPattern: ({ url }: { url: URL }) => url.pathname.startsWith('/api/v1/files/'),
          handler: 'CacheFirst' as const,
          options: {
            cacheName: 'barff-images',
            expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 30 },
            cacheableResponse: { statuses: [0, 200] },
          },
        },
        {
          urlPattern: ({ url, request }: { url: URL; request: Request }) =>
            request.method === 'GET' && url.pathname.startsWith('/api/v1/catalog'),
          handler: 'NetworkFirst' as const,
          options: {
            cacheName: 'barff-catalog',
            networkTimeoutSeconds: 3,
            expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 7 },
            cacheableResponse: { statuses: [200] },
          },
        },
        {
          // B32: bildirishnoma ovozi (nomi xeshli — o'zgarmas) internet yo'qda ham chalinadi.
          urlPattern: ({ url }: { url: URL }) => url.pathname.endsWith('.mp3'),
          handler: 'CacheFirst' as const,
          options: {
            cacheName: 'barff-sounds',
            expiration: { maxEntries: 4 },
            cacheableResponse: { statuses: [200] },
          },
        },
      ],
    },
  };
}

/**
 * iOS splash ekranlari (docs/08 §3): `<link rel="apple-touch-startup-image">` har bir qurilma,
 * yo'nalish va tema uchun. Rasmlar: `node --experimental-strip-types scripts/gen-splash.mjs`.
 */
export function iosSplashLinks(p: Pick<BarffPwaInput, 'base' | 'id'>): Plugin {
  const tags: HtmlTagDescriptor[] = splashEntries(p.id).map((e) => ({
    tag: 'link',
    attrs: {
      rel: 'apple-touch-startup-image',
      media: splashMedia(e.device, e.orientation, e.theme),
      href: `${p.base}splash/${e.file}`,
    },
    injectTo: 'head',
  }));
  return {
    name: 'barff-ios-splash',
    transformIndexHtml: () => tags,
  };
}

/**
 * Boshlang'ich ekran (docs/15 §C.1): JS yuklanguncha `#root` ichida ilova ikonkasi ko'rinadi —
 * sekin internetda oq ekran bo'lmaydi; React birinchi chizishda uni almashtiradi.
 * Inline skript tema'ni CSS'dan oldin qo'yadi (qorong'i rejimda oq chaqnash yo'q) —
 * packages/ui theme.ts bilan bir xil kalit va qoida.
 */
export function bootShell(p: Pick<BarffPwaInput, 'base' | 'name'>): Plugin {
  const themeScript =
    "try{var m=localStorage.getItem('barff-theme');var d=m==='dark'||(m!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light'}catch(e){}";
  const css =
    '.barff-boot{min-height:100dvh;display:grid;place-content:center;justify-items:center;gap:16px;background:var(--bg)}' +
    '.barff-boot img{width:192px;height:192px;border-radius:22%;box-shadow:var(--shadow-lg)}' +
    '.barff-boot span{width:28px;height:28px;border-radius:50%;border:3px solid var(--border);border-top-color:var(--primary);animation:barff-boot-spin .8s linear infinite}' +
    '@keyframes barff-boot-spin{to{transform:rotate(1turn)}}' +
    '@media (prefers-reduced-motion:reduce){.barff-boot span{animation:none}}';
  const shell =
    `<div class="barff-boot" role="status" aria-label="${p.name}">` +
    `<img src="${p.base}icons/boot.webp" alt="" width="192" height="192" fetchpriority="high" />` +
    '<span aria-hidden="true"></span></div>';
  return {
    name: 'barff-boot-shell',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => ({
        html: html.replace('<div id="root"></div>', `<div id="root">${shell}</div>`),
        tags: [
          { tag: 'script', children: themeScript, injectTo: 'head-prepend' },
          { tag: 'style', children: css, injectTo: 'head' },
        ],
      }),
    },
  };
}
