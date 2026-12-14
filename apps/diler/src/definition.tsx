import { ProfilePage, type AppDefinition, lazyPage } from '@barff/core';
import { OfflineLayer, OutboxBadge } from './orders/OfflineLazy';
import { Icon } from '@barff/ui';
import { BarChart3, CloudUpload, LayoutGrid, UserRound } from 'lucide-react';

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
const StatsPage = lazyPage(() => import('./orders/StatsPage'), 'StatsPage');

/**
 * BARFF Agent (v2, docs/13 §1) — savdo agenti ilovasi. Pastki tab bar:
 * Bosh · Katalog · Mijozlar · Buyurtmalar · Profil (docs/17 §2.3).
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
          label: 'nav.home',
          icon: <LayoutGrid aria-hidden />,
          component: HomePage,
        },
        {
          key: 'catalog',
          to: '/catalog',
          label: 'nav.catalog',
          icon: <Icon.JuiceBottle aria-hidden />,
          component: CatalogPage,
        },
        {
          key: 'shops',
          to: '/shops',
          label: 'nav.clients',
          icon: <Icon.DealerShop aria-hidden />,
          component: ShopsPage,
        },
        {
          key: 'orders',
          to: '/orders',
          label: 'nav.orders',
          icon: <Icon.OrderTimeline aria-hidden />,
          component: OrdersPage,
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
    { path: '/product/$id', component: ProductPage, navKey: 'catalog' },
    { path: '/cart', component: CartPage, navKey: 'catalog' },
    { path: '/shops/$id', component: ShopPage, navKey: 'shops' },
    { path: '/checkout', component: CheckoutPage, navKey: 'catalog' },
    { path: '/done/$kind/$id', component: SuccessPage, navKey: 'orders' },
    { path: '/orders/$id', component: OrderPage, navKey: 'orders' },
    { path: '/outbox', component: OutboxPage, navKey: 'profile' },
    { path: '/stats', component: StatsPage, navKey: 'profile' },
  ],
  profileLinks: [
    { to: '/stats', label: 'nav.myStats', icon: <BarChart3 aria-hidden /> },
    { to: '/outbox', label: 'nav.outbox', icon: <CloudUpload aria-hidden />, badge: OutboxBadge },
  ],
  // Offline banner va navbatni avtomatik yuborish (docs/13 §9) — har sahifada.
  layoutExtra: OfflineLayer,
};
