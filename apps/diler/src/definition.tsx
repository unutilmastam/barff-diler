import { ProfilePage, type AppDefinition } from '@barff/core';
import { Icon } from '@barff/ui';
import { LayoutGrid, UserRound } from 'lucide-react';
import { CartPage } from './cart/CartPage';
import { CatalogPage } from './catalog/CatalogPage';
import { ProductPage } from './catalog/ProductPage';
import { HomePage } from './home/HomePage';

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
  ],
};
