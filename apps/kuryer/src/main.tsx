import '@barff/ui/styles.css';
import {
  BarffApp,
  checkForUpdatesHourly,
  createBarffApp,
  lockPortrait,
  showUpdateReady,
} from '@barff/core';
import { initDesign, initTheme } from '@barff/ui';
import { StrictMode, startTransition } from 'react';
import { createRoot } from 'react-dom/client';
import { definition } from './definition';

initTheme();
// S6/B113: Sozlamalar → Dizayn (Klassik / Yumshoq), SMY ruxsati bilan.
initDesign();
// B55: telefon yonga burilganda ilova burilmaydi.
lockPortrait();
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

const root = document.getElementById('root');
if (!root) throw new Error('#root topilmadi');

// Transition — birinchi chizish bo'laklarga bo'linadi (uzun vazifa yo'q, docs/15 §C).
const appRoot = createRoot(root);
startTransition(() => {
  appRoot.render(
    <StrictMode>
      <BarffApp ctx={ctx} />
    </StrictMode>,
  );
});
