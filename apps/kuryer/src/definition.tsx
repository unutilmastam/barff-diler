import { ProfilePage, type AppDefinition } from '@barff/core';
import { Icon } from '@barff/ui';
import { History, UserRound } from 'lucide-react';

/** BARFF Kuryer — Topshiriqlar · Kassa · Tarix · Profil (docs/06 §4). */
export const definition: AppDefinition = {
  id: 'kuryer',
  icon: <Icon.DeliveryTruck aria-hidden />,
  tagline: 'Topshiriqni qabul qiling — Yandex Navigator yo‘lni ko‘rsatadi.',
  groups: [
    {
      items: [
        { key: 'tasks', to: '/', label: 'nav.tasks', icon: <Icon.RouteNavigate aria-hidden /> },
        { key: 'cash', to: '/cash', label: 'nav.cash', icon: <Icon.CashCollect aria-hidden /> },
        { key: 'history', to: '/history', label: 'nav.history', icon: <History aria-hidden /> },
        {
          key: 'profile',
          to: '/profile',
          label: 'nav.profile',
          icon: <UserRound aria-hidden />,
          component: ProfilePage,
        },
      ],
    },
  ],
};
