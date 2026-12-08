import type { AppDefinition } from '@barff/core';
import { Icon } from '@barff/ui';
import { Settings } from 'lucide-react';

/** BARFF Ombor — planshet birinchi: Navbat · Qoldiq · Sozlamalar (docs/06 §3). */
export const definition: AppDefinition = {
  id: 'ombor',
  icon: <Icon.Warehouse aria-hidden />,
  tagline: "Yig'ish navbati, javon joylari va qoldiq — bitta ekranda.",
  groups: [
    {
      items: [
        { key: 'queue', to: '/', label: 'nav.queue', icon: <Icon.PickList aria-hidden /> },
        { key: 'stock', to: '/stock', label: 'nav.stock', icon: <Icon.StockLevel aria-hidden /> },
        { key: 'settings', to: '/settings', label: 'nav.settings', icon: <Settings aria-hidden /> },
      ],
    },
  ],
};
