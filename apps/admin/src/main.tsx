import '@barff/ui/styles.css';
import { UIProvider, initTheme } from '@barff/ui';
import { StrictMode, Suspense, lazy, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

initTheme();

let Page: ComponentType = App;
// /admin/dev/ui — dizayn tizimi namoyishi. Faqat dev rejimda: production build'ga kirmaydi.
if (import.meta.env.DEV && /\/dev\/ui\/?$/.test(window.location.pathname)) {
  Page = lazy(() => import('./dev/DevUiPage'));
}

const root = document.getElementById('root');
if (!root) throw new Error('#root topilmadi');

createRoot(root).render(
  <StrictMode>
    <UIProvider>
      <Suspense>
        <Page />
      </Suspense>
    </UIProvider>
  </StrictMode>,
);
