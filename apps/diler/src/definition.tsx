import {
  DebtPage,
  DebtsPage,
  InvoicesPage,
  ProfilePage,
  type AppDefinition,
  lazyPage,
} from '@barff/core';
import { OfflineLayer, OutboxBadge } from './orders/OfflineLazy';
import { AgentSettingsSlot } from './settings/AgentSettingsSlot';
import { Icon } from '@barff/ui';
import {
  ChartNoAxesColumn,
  CloudUpload,
  HandCoins,
  House,
  Package,
  Plus,
  Settings,
  UserRound,
  UsersRound,
} from 'lucide-react';

// Marshrut bo'yicha kod bo'lish (docs/15 §C.1).
const CartPage = lazyPage(() => import('./cart/CartPage'), 'CartPage');
const CatalogPage = lazyPage(() => import('./catalog/CatalogPage'), 'CatalogPage');
const ProductPage = lazyPage(() => import('./catalog/ProductPage'), 'ProductPage');
const HomePage = lazyPage(() => import('./home/HomePage'), 'HomePage');
const ShopsPage = lazyPage(() => import('./shops/ShopsPage'), 'ShopsPage');
const ShopPage = lazyPage(() => import('./shops/ShopPage'), 'ShopPage');
const CheckoutPage = lazyPage(() => import('./orders/CheckoutPage'), 'CheckoutPage');
const SuccessPage = lazyPage(() => import('./orders/SuccessPage'), 'SuccessPage');
const OrdersPage = lazyPage(() => import('./orders/OrdersPage'), 'OrdersPage');
const OrderPage = lazyPage(() => import('./orders/OrderPage'), 'OrderPage');
const OutboxPage = lazyPage(() => import('./orders/OutboxPage'), 'OutboxPage');
// B80: analitika — @barff/core/analytics (faqat kerakli ilovada, alohida chunk).
const AnalyticsPage = lazyPage(() => import('@barff/core/analytics'), 'AnalyticsPage');

/**
 * BARFF Agent (v2, docs/13 §1) — savdo agenti ilovasi. Pastki tab bar:
 * Bosh sahifa · Mahsulotlar · (+) Yangi buyurtma · Mijozlar · Sozlamalar (B42).
 */
export const definition: AppDefinition = {
  id: 'diler',
  icon: <Icon.JuiceBottle aria-hidden />,
  tagline: 'Magazinlardan buyurtma oling — tez, xatosiz va internetsiz ham.',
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
          // B42: Statistika o'rniga — mahsulotlar katalogi (ko'rish va buyurtma).
          key: 'products',
          to: '/products',
          label: 'nav.products',
          icon: <Package aria-hidden />,
          component: CatalogPage,
        },
        {
          // B41: o'rtadagi "+" — buyurtma katalogdan boshlanadi (savat, rasmiylashtirish shu bo'limda).
          key: 'catalog',
          to: '/catalog',
          label: 'nav.newOrder',
          icon: <Plus aria-hidden />,
          component: CatalogPage,
          primary: true,
        },
        {
          key: 'shops',
          to: '/shops',
          label: 'nav.clients',
          icon: <UsersRound aria-hidden />,
          component: ShopsPage,
        },
        { key: 'settings', to: '/settings', label: 'nav.settings', icon: <Settings aria-hidden /> },
        // Pastki panelda yo'q (kompyuter menyusida bor): bosh sahifa "Barchasi", avatar va
        // Sozlamalar → Statistika (B42) orqali.
        {
          key: 'stats',
          to: '/stats',
          label: 'nav.analytics',
          icon: <ChartNoAxesColumn aria-hidden />,
          component: AnalyticsPage,
        },
        {
          key: 'orders',
          to: '/orders',
          label: 'nav.orders',
          icon: <Icon.OrderTimeline aria-hidden />,
          component: OrdersPage,
        },
        {
          // B57: bosh sahifadagi "Qarzlar" kartasi orqali (avval "Yangi mijozlar" edi).
          key: 'debts',
          to: '/debts',
          label: 'nav.debts',
          icon: <HandCoins aria-hidden />,
          component: DebtsPage,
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
  // B42: Bosh sahifa · Mahsulotlar · (+) Yangi buyurtma · Mijozlar · Sozlamalar.
  // Statistika — Sozlamalar ichida (settingsExtra).
  tabs: ['home', 'products', 'catalog', 'shops', 'settings'],
  tabBar: 'accent',
  tabletTabs: true,
  // Namunada sarlavhada mavzu tugmasi yo'q — Sozlamalarda.
  themeButton: false,
  routes: [
    { path: '/product/$id', component: ProductPage, navKey: 'catalog' },
    { path: '/cart', component: CartPage, navKey: 'catalog' },
    { path: '/shops/$id', component: ShopPage, navKey: 'shops' },
    { path: '/debts/$shopId', component: DebtPage, navKey: 'debts' },
    // B77: nakladnoylar — Sozlamalar → Nakladnoylar.
    { path: '/invoices', component: InvoicesPage, navKey: 'settings' },
    { path: '/checkout', component: CheckoutPage, navKey: 'catalog' },
    { path: '/done/$kind/$id', component: SuccessPage, navKey: 'orders' },
    { path: '/orders/$id', component: OrderPage, navKey: 'orders' },
    { path: '/outbox', component: OutboxPage, navKey: 'profile' },
  ],
  profileLinks: [
    { to: '/stats', label: 'nav.analytics', icon: <ChartNoAxesColumn aria-hidden /> },
    { to: '/outbox', label: 'nav.outbox', icon: <CloudUpload aria-hidden />, badge: OutboxBadge },
  ],
  settingsExtra: AgentSettingsSlot,
  // Offline banner va navbatni avtomatik yuborish (docs/13 §9) — har sahifada.
  layoutExtra: OfflineLayer,
};
