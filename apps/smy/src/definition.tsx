import { SettingsPage, type AppDefinition } from '@barff/core';
import { ShieldCheck, Settings } from 'lucide-react';
import { SubscriptionPage } from './subscription/SubscriptionPage';

/**
 * SMY Control (`/smy/`, faqat VENDOR) — 5-ilova, docs/00 §2, docs/09 §7.
 * B06: skelet. Obuna holati, uzaytirish, to'lovlar, bloklash — B07.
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
