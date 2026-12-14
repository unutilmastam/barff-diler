import { ProfilePage, lazyPage, type AppDefinition } from '@barff/core';
import { Icon } from '@barff/ui';
import { History, UserRound } from 'lucide-react';
import { DutyLayer } from './tasks/DutyLazy';

// Marshrut bo'yicha kod bo'lish (docs/15 §C.1).
const TasksPage = lazyPage(() => import('./tasks/TasksPage'), 'TasksPage');
const TaskPage = lazyPage(() => import('./tasks/TaskPage'), 'TaskPage');
const DeliverPage = lazyPage(() => import('./tasks/DeliverPage'), 'DeliverPage');
const CashPage = lazyPage(() => import('./tasks/CashPage'), 'CashPage');
const HistoryPage = lazyPage(() => import('./tasks/HistoryPage'), 'HistoryPage');

/** BARFF Kuryer — Topshiriqlar · Kassa · Tarix · Profil (docs/06 §4). */
export const definition: AppDefinition = {
  id: 'kuryer',
  icon: <Icon.DeliveryTruck aria-hidden />,
  tagline: 'Topshiriqni qabul qiling — Yandex Navigator yo‘lni ko‘rsatadi.',
  groups: [
    {
      items: [
        {
          key: 'tasks',
          to: '/',
          label: 'nav.tasks',
          icon: <Icon.RouteNavigate aria-hidden />,
          component: TasksPage,
        },
        {
          key: 'cash',
          to: '/cash',
          label: 'nav.cash',
          icon: <Icon.CashCollect aria-hidden />,
          component: CashPage,
        },
        {
          key: 'history',
          to: '/history',
          label: 'nav.history',
          icon: <History aria-hidden />,
          component: HistoryPage,
        },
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
  routes: [
    { path: '/task/$id', component: TaskPage, navKey: 'tasks' },
    { path: '/task/$id/deliver', component: DeliverPage, navKey: 'tasks' },
  ],
  // «Ishdaman» da GPS har sahifada ishlaydi (B15, docs/11 §3).
  layoutExtra: DutyLayer,
  // R21: kuryer ilovasi faqat telefon uchun (SAVOLLAR 141).
  phoneOnly: true,
};
