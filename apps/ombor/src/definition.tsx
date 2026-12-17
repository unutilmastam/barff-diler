import { DebtPage, DebtsPage, InvoicesPage, lazyPage, type AppDefinition } from '@barff/core';
import { Icon } from '@barff/ui';
import { HandCoins, Send, Settings } from 'lucide-react';

// Marshrut bo'yicha kod bo'lish (docs/15 §C.1).
const QueuePage = lazyPage(() => import('./queue/QueuePage'), 'QueuePage');
const PickPage = lazyPage(() => import('./queue/PickPage'), 'PickPage');
const StockPage = lazyPage(() => import('./StockPage'), 'StockPage');
const SentPage = lazyPage(() => import('./sent/SentPage'), 'SentPage');
const SentOrderPage = lazyPage(() => import('./sent/SentOrderPage'), 'SentOrderPage');

/** BARFF Ombor — planshet birinchi: Navbat · Yuborilganlar · Qarzlar · Qoldiq · Sozlamalar (docs/06 §3). */
export const definition: AppDefinition = {
  id: 'ombor',
  icon: <Icon.Warehouse aria-hidden />,
  tagline: "Yig'ish navbati, javon joylari va qoldiq — bitta ekranda.",
  groups: [
    {
      items: [
        {
          key: 'queue',
          to: '/',
          label: 'nav.queue',
          icon: <Icon.PickList aria-hidden />,
          component: QueuePage,
        },
        {
          // B51: kuryerga berilganlar tarixi va kuryer holati.
          key: 'sent',
          to: '/sent',
          label: 'nav.sent',
          icon: <Send aria-hidden />,
          component: SentPage,
        },
        {
          // B57: qarzdorlar — pul olish, muddatni uzaytirish, kim nima qilgani.
          key: 'debts',
          to: '/debts',
          label: 'nav.debts',
          icon: <HandCoins aria-hidden />,
          component: DebtsPage,
        },
        {
          key: 'stock',
          to: '/stock',
          label: 'nav.stock',
          icon: <Icon.StockLevel aria-hidden />,
          component: StockPage,
        },
        { key: 'settings', to: '/settings', label: 'nav.settings', icon: <Settings aria-hidden /> },
      ],
    },
  ],
  // B54: sarlavhada — chat, qo'ng'iroqcha, rasm (mijoz talabi); mavzu — Sozlamalarda.
  themeButton: false,
  headerAvatar: true,
  routes: [
    { path: '/pick/$id', component: PickPage, navKey: 'queue' },
    { path: '/sent/$id', component: SentOrderPage, navKey: 'sent' },
    { path: '/debts/$shopId', component: DebtPage, navKey: 'debts' },
    // B77: nakladnoylar — Sozlamalar → Nakladnoylar.
    { path: '/invoices', component: InvoicesPage, navKey: 'settings' },
  ],
};
