import { DebtPage, DebtsPage, InvoicesPage, lazyPage, type AppDefinition } from '@barff/core';
import { Role } from '@barff/shared';
import { Icon } from '@barff/ui';
import {
  ChartColumn,
  ChartNoAxesCombined,
  Contact,
  FileClock,
  Gift,
  HandCoins,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Send,
  SlidersHorizontal,
  Tags,
  Trophy,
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

// B18: boshqaruv paneli — bitta chunk, bir marta import (preload ro'yxati takrorlanmasin).
const board = () => import('./board/boardPages');
const DashboardPage = lazyPage(board, 'DashboardPage');
const ActivityPage = lazyPage(board, 'ActivityPage');
const UserDayPage = lazyPage(board, 'UserDayPage');
const ShopMapPage = lazyPage(board, 'ShopMapPage');
const ReportsPage = lazyPage(board, 'ReportsPage');
const ShopsPage = lazyPage(board, 'ShopsPage');
const ShopDetailPage = lazyPage(board, 'ShopDetailPage');
const AgentsPage = lazyPage(board, 'AgentsPage');
const CouriersPage = lazyPage(board, 'CouriersPage');
const AuditPage = lazyPage(board, 'AuditPage');

// B118: konkurs (SMY Control ruxsati bilan).
const KonkursPage = lazyPage(() => import('./konkurs/KonkursPage'), 'KonkursPage');
const StaffPage = lazyPage(() => import('./users/StaffPage'), 'StaffPage');
const TelegramPage = lazyPage(() => import('./settings/TelegramPage'), 'TelegramPage');
const MailPage = lazyPage(() => import('./settings/MailPage'), 'MailPage');
const RegisterPage = lazyPage(() => import('./invoices/RegisterPage'), 'RegisterPage');
const BonusesPage = lazyPage(() => import('./invoices/BonusesPage'), 'BonusesPage');
// B80: analitika — @barff/core/analytics (faqat kerakli ilovada, alohida chunk).
const AnalyticsPage = lazyPage(() => import('@barff/core/analytics'), 'AnalyticsPage');
const DataSetupPage = lazyPage(() => import('./settings/DataSetupPage'), 'DataSetupPage');
const BackupPage = lazyPage(() => import('./backup/BackupPage'), 'BackupPage');
const SystemSettingsPage = lazyPage(
  () => import('./settings/SystemSettingsPage'),
  'SystemSettingsPage',
);

const { ACCOUNTANT, ADMIN, MANAGER, OWNER } = Role;
/** Boshqaruv: admin va menejer. Direktor (OWNER) — faqat ko'rish (docs/02 §5). */
const STAFF = [ADMIN, MANAGER] as const;
/** Ko'rish: boshqaruv + direktor (tahrir sahifaning o'zida yashiriladi, server tekshiradi). */
const VIEW = [ADMIN, MANAGER, OWNER] as const;

/** BARFF Admin — Sidebar (docs/06 §2). Menyu rolga qarab; ruxsat baribir serverda tekshiriladi. */
export const definition: AppDefinition = {
  id: 'admin',
  icon: <LayoutDashboard aria-hidden />,
  tagline: 'Buyurtmalar, ombor, yetkazish va moliya — yagona boshqaruv paneli.',
  // B115: telefonda "Ko'proq" o'rniga — sarlavhadagi uch chiziqcha (o'ng menyu paneli);
  // pastki panelda 5-bo'lim — Analitika.
  menuDrawer: true,
  tabs: ['dashboard', 'orders', 'debts', 'dispatch', 'analytics'],
  groups: [
    {
      title: 'nav.groupMain',
      items: [
        {
          key: 'dashboard',
          to: '/',
          label: 'nav.dashboard',
          icon: <LayoutDashboard aria-hidden />,
          // Barcha admin rollari (yo'naltirish halqasi bo'lmasin — roles berilmaydi).
          component: DashboardPage,
        },
        {
          key: 'orders',
          to: '/orders',
          label: 'nav.orders',
          icon: <Icon.OrderNew aria-hidden />,
          component: OrdersPage,
        },
        {
          // B57: qarzdorlar — telefonda pastki menyuda, planshet/kompyuterda yon menyuda.
          key: 'debts',
          to: '/debts',
          label: 'nav.debts',
          icon: <HandCoins aria-hidden />,
          roles: [ADMIN, MANAGER, ACCOUNTANT, OWNER],
          component: DebtsPage,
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
          // B77: nakladnoylar — raqam bo'yicha qidirish, reestr (zavod direktori uchun).
          key: 'invoices',
          to: '/invoices',
          label: 'nav.invoices',
          icon: <Icon.SetInvoice aria-hidden />,
          roles: [ADMIN, MANAGER, ACCOUNTANT, OWNER],
          component: InvoicesPage,
        },
        {
          // B89: berilgan bonuslar — oy/davr jami, mahsulot bo'yicha, alohida bonus nakladnoy.
          key: 'bonuses',
          to: '/bonuses',
          label: 'nav.bonuses',
          icon: <Gift aria-hidden />,
          roles: [ADMIN, MANAGER, ACCOUNTANT, OWNER],
          component: BonusesPage,
        },
        {
          // B80: analitika — moliya, top mahsulotlar, faol magazinlar va agentlar.
          key: 'analytics',
          to: '/analytics',
          label: 'nav.analytics',
          icon: <ChartNoAxesCombined aria-hidden />,
          roles: [ADMIN, MANAGER, ACCOUNTANT, OWNER],
          component: AnalyticsPage,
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
        {
          // B18 (docs/15 §A): xodimlar faoliyati.
          key: 'activity',
          to: '/activity',
          label: 'nav.activity',
          icon: <Icon.OrderTimeline aria-hidden />,
          roles: VIEW,
          component: ActivityPage,
        },
        {
          // B18 (docs/10 §B): magazinlar xaritasi.
          key: 'shopMap',
          to: '/map',
          label: 'nav.shopMap',
          icon: <Icon.MapPinStore aria-hidden />,
          roles: [ADMIN, MANAGER, OWNER, ACCOUNTANT],
          component: ShopMapPage,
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
          roles: VIEW,
          component: ShopsPage,
        },
        {
          // v2 (docs/00 §3): Dilerlar = savdo agentlari (AGENT). Arizalar bo'limi olib tashlandi.
          key: 'agents',
          to: '/agents',
          label: 'nav.agents',
          icon: <Contact aria-hidden />,
          roles: VIEW,
          component: AgentsPage,
        },
        {
          key: 'couriers',
          to: '/couriers',
          label: 'nav.couriers',
          icon: <Icon.Courier aria-hidden />,
          roles: VIEW,
          component: CouriersPage,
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
        {
          key: 'konkurs',
          to: '/konkurs',
          label: 'nav.konkurs',
          icon: <Trophy aria-hidden />,
          roles: [ADMIN, OWNER, MANAGER],
          component: KonkursPage,
          // B118: SMY Control "Admin ilovasiga chiqarish" yoqmaguncha ko'rinmaydi.
          hideWhen: (l) => l?.konkurs !== true,
        },
        {
          key: 'reports',
          to: '/reports',
          label: 'nav.reports',
          icon: <ChartColumn aria-hidden />,
          roles: [ADMIN, MANAGER, OWNER, ACCOUNTANT],
          component: ReportsPage,
        },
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
          key: 'telegram',
          to: '/system-settings/telegram',
          label: 'nav.telegram',
          icon: <Send aria-hidden />,
          roles: [ADMIN],
          component: TelegramPage,
        },
        {
          key: 'audit',
          to: '/audit',
          label: 'nav.audit',
          icon: <FileClock aria-hidden />,
          roles: [ADMIN, OWNER],
          component: AuditPage,
        },
        {
          // docs/09 §7: faqat ko'rish (uzaytirish — SMY Control).
          key: 'subscription',
          to: '/subscription',
          label: 'nav.subscription',
          icon: <ShieldCheck aria-hidden />,
          roles: [ADMIN, OWNER],
          component: SubscriptionPage,
          // B64: SMY Control yashirsa — faqat tugma yo'qoladi, obuna o'zgarmaydi.
          hideWhen: (l) => l?.subscriptionNavHidden === true,
        },
        { key: 'settings', to: '/settings', label: 'nav.settings', icon: <Settings aria-hidden /> },
      ],
    },
  ],
  routes: [
    { path: '/orders/$id', component: OrderDetailPage, navKey: 'orders' },
    // B77: nakladnoylar reestri (zavod direktori uchun).
    { path: '/invoices/register', component: RegisterPage, navKey: 'invoices' },
    {
      path: '/system-settings/mail',
      component: MailPage,
      navKey: 'systemSettings',
      roles: [ADMIN],
    },
    {
      path: '/system-settings/data',
      component: DataSetupPage,
      navKey: 'systemSettings',
      roles: [ADMIN],
    },
    // B94: zaxira nusxalar.
    {
      path: '/system-settings/backup',
      component: BackupPage,
      navKey: 'systemSettings',
      roles: [ADMIN],
    },
    { path: '/activity/$id', component: UserDayPage, navKey: 'activity', roles: VIEW },
    { path: '/shops/$id', component: ShopDetailPage, navKey: 'shops', roles: VIEW },
    {
      path: '/debts/$shopId',
      component: DebtPage,
      navKey: 'debts',
      roles: [ADMIN, MANAGER, ACCOUNTANT, OWNER],
    },
    { path: '/products/new', component: ProductFormPage, navKey: 'products', roles: STAFF },
    { path: '/products/$id', component: ProductFormPage, navKey: 'products', roles: STAFF },
  ],
};
