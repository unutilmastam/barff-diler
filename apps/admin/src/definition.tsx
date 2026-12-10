import { lazyPage, type AppDefinition } from '@barff/core';
import { Role } from '@barff/shared';
import { Icon } from '@barff/ui';
import {
  ChartColumn,
  Contact,
  FileClock,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Tags,
  UsersRound,
} from 'lucide-react';

// Marshrut bo'yicha kod bo'lish (docs/15 §C.1).
const OrderDetailPage = lazyPage(() => import('./orders/OrderDetailPage'), 'OrderDetailPage');
const OrdersPage = lazyPage(() => import('./orders/OrdersPage'), 'OrdersPage');
const PriceListsPage = lazyPage(() => import('./price-lists/PriceListsPage'), 'PriceListsPage');
const ProductFormPage = lazyPage(() => import('./products/ProductFormPage'), 'ProductFormPage');
const ProductsPage = lazyPage(() => import('./products/ProductsPage'), 'ProductsPage');
const SubscriptionPage = lazyPage(
  () => import('./subscription/SubscriptionPage'),
  'SubscriptionPage',
);

const DispatchPage = lazyPage(() => import('./dispatch/DispatchPage'), 'DispatchPage');
const TrackingPage = lazyPage(() => import('./tracking/TrackingPage'), 'TrackingPage');
const WarehousePage = lazyPage(() => import('./warehouse/WarehousePage'), 'WarehousePage');

const FinancePage = lazyPage(() => import('./finance/FinancePage'), 'FinancePage');

const StaffPage = lazyPage(() => import('./users/StaffPage'), 'StaffPage');
const TelegramPage = lazyPage(() => import('./settings/TelegramPage'), 'TelegramPage');
const SystemSettingsPage = lazyPage(
  () => import('./settings/SystemSettingsPage'),
  'SystemSettingsPage',
);

const { ACCOUNTANT, ADMIN, MANAGER, OWNER } = Role;
/** Boshqaruv: admin va menejer. Direktor (OWNER) — faqat ko'rish (docs/02 §5). */
const STAFF = [ADMIN, MANAGER] as const;

/** BARFF Admin — Sidebar (docs/06 §2). Menyu rolga qarab; ruxsat baribir serverda tekshiriladi. */
export const definition: AppDefinition = {
  id: 'admin',
  icon: <LayoutDashboard aria-hidden />,
  tagline: 'Buyurtmalar, ombor, yetkazish va moliya — yagona boshqaruv paneli.',
  groups: [
    {
      title: 'nav.groupMain',
      items: [
        {
          key: 'dashboard',
          to: '/',
          label: 'nav.dashboard',
          icon: <LayoutDashboard aria-hidden />,
        },
        {
          key: 'orders',
          to: '/orders',
          label: 'nav.orders',
          icon: <Icon.OrderNew aria-hidden />,
          component: OrdersPage,
        },
        {
          key: 'dispatch',
          to: '/dispatch',
          label: 'nav.dispatch',
          icon: <Icon.DeliveryTruck aria-hidden />,
          // Direktor — faqat ko'rish (server biriktirishni ADMIN/MANAGER/WAREHOUSE ga beradi).
          roles: [ADMIN, MANAGER, OWNER],
          component: DispatchPage,
        },
        {
          key: 'warehouse',
          to: '/warehouse',
          label: 'nav.warehouse',
          icon: <Icon.Warehouse aria-hidden />,
          // Qoldiq: admin/menejer ko'radi va (admin) tuzatadi, direktor — faqat ko'rish.
          roles: [ADMIN, MANAGER, OWNER],
          component: WarehousePage,
        },
        {
          // Jonli kuzatuv (B15, docs/11): kuryer telefonidan joylashuv.
          key: 'tracking',
          to: '/tracking',
          label: 'nav.tracking',
          icon: <Icon.RouteNavigate aria-hidden />,
          roles: [ADMIN, MANAGER, OWNER],
          component: TrackingPage,
        },
      ],
    },
    {
      title: 'nav.groupCatalog',
      items: [
        {
          key: 'products',
          to: '/products',
          label: 'nav.products',
          icon: <Icon.JuiceBottle aria-hidden />,
          roles: STAFF,
          component: ProductsPage,
        },
        {
          key: 'priceLists',
          to: '/price-lists',
          label: 'nav.priceLists',
          icon: <Tags aria-hidden />,
          // Direktor — faqat ko'rish (sahifa o'zi tahrirni yashiradi, server EDIT rolini tekshiradi).
          roles: [ADMIN, MANAGER, OWNER],
          component: PriceListsPage,
        },
      ],
    },
    {
      title: 'nav.groupPeople',
      items: [
        {
          key: 'shops',
          to: '/shops',
          label: 'nav.shops',
          icon: <Icon.DealerShop aria-hidden />,
          roles: STAFF,
        },
        {
          // v2 (docs/00 §3): Dilerlar = savdo agentlari (AGENT). Arizalar bo'limi olib tashlandi.
          key: 'agents',
          to: '/agents',
          label: 'nav.agents',
          icon: <Contact aria-hidden />,
          roles: STAFF,
        },
        {
          key: 'couriers',
          to: '/couriers',
          label: 'nav.couriers',
          icon: <Icon.Courier aria-hidden />,
          roles: STAFF,
        },
      ],
    },
    {
      title: 'nav.groupFinance',
      items: [
        {
          // B17 (docs/10 §A): menejer — faqat To'lovlar va Qarzdorlar; direktor — ko'rish.
          key: 'finance',
          to: '/finance',
          label: 'nav.finance',
          icon: <Icon.CreditDebt aria-hidden />,
          roles: [ADMIN, ACCOUNTANT, MANAGER, OWNER],
          component: FinancePage,
        },
        { key: 'reports', to: '/reports', label: 'nav.reports', icon: <ChartColumn aria-hidden /> },
      ],
    },
    {
      title: 'nav.groupSystem',
      items: [
        {
          key: 'users',
          to: '/users',
          label: 'nav.users',
          icon: <UsersRound aria-hidden />,
          roles: [ADMIN],
          component: StaffPage,
        },
        {
          key: 'systemSettings',
          to: '/system-settings',
          label: 'nav.systemSettings',
          icon: <SlidersHorizontal aria-hidden />,
          roles: [ADMIN],
          component: SystemSettingsPage,
        },
        {
          key: 'audit',
          to: '/audit',
          label: 'nav.audit',
          icon: <FileClock aria-hidden />,
          roles: [ADMIN, OWNER],
        },
        {
          // docs/09 §7: faqat ko'rish (uzaytirish — SMY Control).
          key: 'subscription',
          to: '/subscription',
          label: 'nav.subscription',
          icon: <ShieldCheck aria-hidden />,
          roles: [ADMIN, OWNER],
          component: SubscriptionPage,
        },
        { key: 'settings', to: '/settings', label: 'nav.settings', icon: <Settings aria-hidden /> },
      ],
    },
  ],
  routes: [
    { path: '/orders/$id', component: OrderDetailPage, navKey: 'orders' },
    {
      path: '/system-settings/telegram',
      component: TelegramPage,
      navKey: 'systemSettings',
      roles: [ADMIN],
    },
    { path: '/products/new', component: ProductFormPage, navKey: 'products', roles: STAFF },
    { path: '/products/$id', component: ProductFormPage, navKey: 'products', roles: STAFF },
  ],
};
