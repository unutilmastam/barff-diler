import '@barff/ui/styles.css';
import { BarffApp, createBarffApp } from '@barff/core';
import { initTheme } from '@barff/ui';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { definition } from './definition';

initTheme();
const ctx = createBarffApp(definition, import.meta.env.BASE_URL);

const root = document.getElementById('root');
if (!root) throw new Error('#root topilmadi');

createRoot(root).render(
  <StrictMode>
    <BarffApp ctx={ctx} />
  </StrictMode>,
);
