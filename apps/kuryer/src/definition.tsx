import { InvoicesPage, lazyPage, type AppDefinition } from '@barff/core';
import { Icon } from '@barff/ui';
import { ChartNoAxesColumn, ClipboardList, House, Settings } from 'lucide-react';
import { HeaderEnd, HeaderStart, KuryerSettings } from './home/Header';
import { DutyLayer } from './tasks/DutyLazy';

// Marshrut bo'yicha kod bo'lish (docs/15 §C.1).
const HomePage = lazyPage(() => import('./home/HomePage'), 'HomePage');
const TasksPage = lazyPage(() => import('./tasks/TasksPage'), 'TasksPage');
const StatsPage = lazyPage(() => import('./home/StatsPage'), 'StatsPage');
const TaskPage = lazyPage(() => import('./tasks/TaskPage'), 'TaskPage');
const DeliverPage = lazyPage(() => import('./tasks/DeliverPage'), 'DeliverPage');
const CashPage = lazyPage(() => import('./tasks/CashPage'), 'CashPage');
const HistoryPage = lazyPage(() => import('./tasks/HistoryPage'), 'HistoryPage');

/** BARFF Kuryer — Asosiy · Buyurtmalar · Statistika · Sozlamalar (B31, mijoz namunasi). */
export const definition: AppDefinition = {
  id: 'kuryer',
  icon: <Icon.DeliveryTruck aria-hidden />,
  tagline: 'Topshiriqni qabul qiling — Yandex Navigator yo‘lni ko‘rsatadi.',
  groups: [
    {
      items: [
        {
          key: 'home',
          to: '/',
          label: 'nav.main',
          icon: <House aria-hidden />,
          component: HomePage,
        },
        {
          key: 'tasks',
          to: '/orders',
          label: 'nav.orders',
          icon: <ClipboardList aria-hidden />,
          component: TasksPage,
        },
        {
          key: 'stats',
          to: '/stats',
          label: 'nav.stats',
          icon: <ChartNoAxesColumn aria-hidden />,
          component: StatsPage,
        },
        { key: 'settings', to: '/settings', label: 'nav.settings', icon: <Settings aria-hidden /> },
      ],
    },
  ],
  routes: [
    { path: '/task/$id', component: TaskPage, navKey: 'tasks' },
    { path: '/task/$id/deliver', component: DeliverPage, navKey: 'tasks' },
    { path: '/cash', component: CashPage, navKey: 'stats' },
    { path: '/history', component: HistoryPage, navKey: 'stats' },
    // B77: nakladnoylar — Sozlamalar → Nakladnoylar.
    { path: '/invoices', component: InvoicesPage, navKey: 'settings' },
  ],
  // «Ish» da GPS har sahifada ishlaydi (B15, docs/11 §3); yangi topshiriq signali ham.
  layoutExtra: DutyLayer,
  // R21: kuryer ilovasi faqat telefon uchun (SAVOLLAR 141).
  phoneOnly: true,
  // B31: «Ish / Dam» qo'ng'iroqcha oldida, avatar oxirida; mavzu tugmasi — Sozlamalarda.
  headerStart: HeaderStart,
  headerEnd: HeaderEnd,
  themeButton: false,
  tabBar: 'accent',
  settingsExtra: KuryerSettings,
};
