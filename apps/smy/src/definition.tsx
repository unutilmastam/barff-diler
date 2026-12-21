import { SettingsPage, type AppDefinition, lazyPage } from '@barff/core';
import {
  ChartColumn,
  House,
  ReceiptText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { FaceIdSettings } from './face/FaceIdSettingsLazy';
import { LockGate } from './face/LockGate';

// Marshrut bo'yicha kod bo'lish (docs/15 §C.1).
const HomePage = lazyPage(() => import('./home/HomePage'), 'HomePage');
const AppDetailPage = lazyPage(() => import('./home/AppDetailPage'), 'AppDetailPage');
const ControlPage = lazyPage(() => import('./control/ControlPage'), 'ControlPage');
const PaymentsPage = lazyPage(() => import('./payments/PaymentsPage'), 'PaymentsPage');
const SubscriptionPage = lazyPage(
  () => import('./subscription/SubscriptionPage'),
  'SubscriptionPage',
);
const UsagePage = lazyPage(() => import('./usage/UsagePage'), 'UsagePage');
// B98: o'z kirish oynasi (Face ID) — BARFF ilovalarinikidan farqli.
const SmyLoginPage = lazyPage(() => import('./login/SmyLoginPage'), 'SmyLoginPage');

/**
 * SMY Control (`/smy/`, faqat VENDOR) — 5-ilova, docs/00 §2, docs/09 §7.
 * B99: operatsion konsol (grafit + qahrabo, mijoz tasdiqlagan konsept), Face ID qulfi.
 * Bosh sahifa → Obuna → (o'rtada) Boshqaruv → Statistika → Sozlamalar.
 */
export const definition: AppDefinition = {
  id: 'smy',
  icon: <ShieldCheck aria-hidden />,
  tagline: 'SMY TECHNOLOGY — Smart Management System.',
  loginPage: SmyLoginPage,
  settingsExtra: FaceIdSettings,
  // B99: Face ID qulfi — ilova ochilganda (va uzoq fonda turib qaytganda) avtomatik.
  layoutExtra: LockGate,
  themeButton: false,
  tabBar: 'plain',
  tabs: ['home', 'subscription', 'control', 'usage', 'settings'],
  groups: [
    {
      items: [
        {
          key: 'home',
          to: '/',
          label: 'nav.homePage',
          icon: <House aria-hidden />,
          component: HomePage,
        },
        {
          key: 'subscription',
          to: '/subscription',
          label: 'nav.subscription',
          icon: <ShieldCheck aria-hidden />,
          component: SubscriptionPage,
        },
        {
          key: 'control',
          to: '/control',
          label: 'nav.control',
          icon: <SlidersHorizontal aria-hidden />,
          component: ControlPage,
        },
        {
          key: 'usage',
          to: '/usage',
          label: 'nav.usage',
          icon: <ChartColumn aria-hidden />,
          component: UsagePage,
        },
        {
          key: 'payments',
          to: '/payments',
          label: 'nav.subscriptionPayments',
          icon: <ReceiptText aria-hidden />,
          component: PaymentsPage,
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
  routes: [{ path: '/apps/$id', component: AppDetailPage, navKey: 'home' }],
};
