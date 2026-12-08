import '@barff/ui/styles.css';
import { initI18n } from '@barff/core';
import { initTheme, UIProvider } from '@barff/ui';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { ApplyPage } from './ApplyPage';

initTheme();
const i18n = initI18n();

const root = document.getElementById('root');
if (!root) throw new Error('#root topilmadi');

createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <UIProvider>
        <ApplyPage />
      </UIProvider>
    </I18nextProvider>
  </StrictMode>,
);
