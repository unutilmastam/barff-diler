import { SettingsPage, type AppDefinition, lazyPage } from '@barff/core';
import { ChartColumn, ReceiptText, Settings, ShieldCheck, SlidersHorizontal } from 'lucide-react';

// Marshrut bo'yicha kod bo'lish (docs/15 §C.1).
const ControlPage = lazyPage(() => import('./control/ControlPage'), 'ControlPage');
const PaymentsPage = lazyPage(() => import('./payments/PaymentsPage'), 'PaymentsPage');
const SubscriptionPage = lazyPage(
  () => import('./subscription/SubscriptionPage'),
  'SubscriptionPage',
);
const UsagePage = lazyPage(() => import('./usage/UsagePage'), 'UsagePage');

/**
 * SMY Control (`/smy/`, faqat VENDOR) — 5-ilova, docs/00 §2, docs/09 §7.
 * Obuna holati va uzaytirish, to'lovlar + kvitansiya, statistika, boshqaruv (bloklash).
 * Portalda ko'rsatilmaydi; belgi o'rniga to'liq "SMY TECHNOLOGY" logotipi.
 */
export const definition: AppDefinition = {
  id: 'smy',
  icon: <ShieldCheck aria-hidden />,
  tagline: 'SMY TECHNOLOGY — obuna va tizim holati.',
  groups: [
    {
      items: [
        {
          key: 'subscription',
          to: '/',
          label: 'nav.subscription',
          icon: <ShieldCheck aria-hidden />,
          component: SubscriptionPage,
        },
        {
          key: 'payments',
          to: '/payments',
          label: 'nav.subscriptionPayments',
          icon: <ReceiptText aria-hidden />,
          component: PaymentsPage,
        },
        {
          key: 'usage',
          to: '/usage',
          label: 'nav.usage',
          icon: <ChartColumn aria-hidden />,
          component: UsagePage,
        },
        {
          key: 'control',
          to: '/control',
          label: 'nav.control',
          icon: <SlidersHorizontal aria-hidden />,
          component: ControlPage,
        },
        {
          key: 'settings',
          to: '/settings',
          label: 'nav.settings',
          icon: <Settings aria-hidden />,
          component: SettingsPage,
        },
      ],
    },
  ],
};
