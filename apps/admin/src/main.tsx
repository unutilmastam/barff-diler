import '@barff/ui/styles.css';
import { BarffApp, createBarffApp } from '@barff/core';
import { UIProvider, initTheme } from '@barff/ui';
import { StrictMode, Suspense, lazy } from 'react';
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
  createRoot(root).render(
    <StrictMode>
      <BarffApp ctx={ctx} />
    </StrictMode>,
  );
}
