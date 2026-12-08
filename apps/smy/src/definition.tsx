import { SettingsPage, type AppDefinition } from '@barff/core';
import { ChartColumn, ReceiptText, Settings, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { ControlPage } from './control/ControlPage';
import { PaymentsPage } from './payments/PaymentsPage';
import { SubscriptionPage } from './subscription/SubscriptionPage';
import { UsagePage } from './usage/UsagePage';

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
