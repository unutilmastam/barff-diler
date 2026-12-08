import { ProfilePage, type AppDefinition } from '@barff/core';
import { Icon } from '@barff/ui';
import { UserRound, Wallet } from 'lucide-react';
import { CartPage } from './cart/CartPage';
import { CatalogPage } from './catalog/CatalogPage';
import { ProductPage } from './catalog/ProductPage';

/** BARFF Diler — pastki tab bar: Katalog · Buyurtmalar · Balans · Profil (docs/06 §1). */
export const definition: AppDefinition = {
  id: 'mijoz',
  icon: <Icon.JuiceBottle aria-hidden />,
  tagline: 'Sharbatlarni buyurtma qiling va yetkazishni real vaqtda kuzating.',
  groups: [
    {
      items: [
        {
          key: 'catalog',
          to: '/',
          label: 'nav.catalog',
          icon: <Icon.JuiceBottle aria-hidden />,
          component: CatalogPage,
        },
        {
          key: 'orders',
          to: '/orders',
          label: 'nav.orders',
          icon: <Icon.OrderTimeline aria-hidden />,
        },
        { key: 'balance', to: '/balance', label: 'nav.balance', icon: <Wallet aria-hidden /> },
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
