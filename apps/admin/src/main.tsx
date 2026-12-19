import '@barff/ui/styles.css';
import { BarffApp, checkForUpdatesHourly, createBarffApp, showUpdateReady } from '@barff/core';
import { UIProvider, initTheme } from '@barff/ui';
import { StrictMode, Suspense, lazy, startTransition } from 'react';
import { createRoot } from 'react-dom/client';
import { definition } from './definition';

initTheme();

const root = document.getElementById('root');
if (!root) throw new Error('#root topilmadi');

// /admin/dev/ui — dizayn tizimi namoyishi. Faqat dev rejimda: production build'ga kirmaydi.
if (import.meta.env.DEV && /\/dev\/ui\/?$/.test(window.location.pathname)) {
  const DevUiPage = lazy(() => import('./dev/DevUiPage'));
  createRoot(root).render(
    <StrictMode>
      <UIProvider>
        <Suspense>
          <DevUiPage />
        </Suspense>
      </UIProvider>
    </StrictMode>,
  );
} else {
  const ctx = createBarffApp(definition, import.meta.env.BASE_URL);
  // Service worker (docs/08 §5): yangi versiya — "Yangilash" toast, avtomatik qayta yuklash yo'q.
  // `load` dan keyin, alohida chunk — workbox-window boshlang'ich JS'ga kirmaydi (docs/15 §C).
  window.addEventListener(
    'load',
    () => {
      void import('virtual:pwa-register').then(({ registerSW }) => {
        const updateSW = registerSW({
          onNeedRefresh() {
            showUpdateReady(ctx.i18n.t, () => {
              void updateSW(true);
            });
          },
          onRegisteredSW(_url, reg) {
            checkForUpdatesHourly(reg);
          },
        });
      });
    },
    { once: true },
  );

  // B94: zaxirani kompyuter papkasiga har kuni saqlash — alohida chunk, bo'sh vaqtda.
  setTimeout(() => {
    void import('./backup/folder').then((m) => {
      m.startBackupFolder(ctx.session);
    });
  }, 8000);

  // Transition — birinchi chizish bo'laklarga bo'linadi (uzun vazifa yo'q, docs/15 §C).
  const appRoot = createRoot(root);
  startTransition(() => {
    appRoot.render(
      <StrictMode>
        <BarffApp ctx={ctx} />
      </StrictMode>,
    );
  });
}
