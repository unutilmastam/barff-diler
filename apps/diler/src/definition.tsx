import { ProfilePage, type AppDefinition, lazyPage } from '@barff/core';
import { Icon } from '@barff/ui';
import { LayoutGrid, UserRound } from 'lucide-react';

// Marshrut bo'yicha kod bo'lish (docs/15 §C.1).
const CartPage = lazyPage(() => import('./cart/CartPage'), 'CartPage');
const CatalogPage = lazyPage(() => import('./catalog/CatalogPage'), 'CatalogPage');
const ProductPage = lazyPage(() => import('./catalog/ProductPage'), 'ProductPage');
const HomePage = lazyPage(() => import('./home/HomePage'), 'HomePage');
const ShopsPage = lazyPage(() => import('./shops/ShopsPage'), 'ShopsPage');
const ShopPage = lazyPage(() => import('./shops/ShopPage'), 'ShopPage');

/**
 * BARFF Diler (v2, docs/13 §1) — savdo agenti ilovasi. Pastki tab bar:
 * Bosh · Katalog · Magazinlar · Buyurtmalar · Profil.
 * Katalog kartalari va savat — B08 da davom ettiriladi (hozircha standart narx turi).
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
          label: 'nav.shops',
          icon: <Icon.DealerShop aria-hidden />,
          component: ShopsPage,
        },
        {
          key: 'orders',
          to: '/orders',
          label: 'nav.orders',
          icon: <Icon.OrderTimeline aria-hidden />,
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
  ],
};
