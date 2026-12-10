import { PageBody, PageHeader, Tabs, TabsList, TabsTrigger } from '@barff/ui';
import {
  ChartColumn,
  FileSpreadsheet,
  HandCoins,
  LayoutDashboard,
  Receipt,
  Scale,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Period } from './api';
import { CashTab } from './CashTab';
import { PeriodBar } from './common';
import { defaultPeriod, useFinanceAccess } from './format';
import { DebtorsTab } from './DebtorsTab';
import { ExpensesTab } from './ExpensesTab';
import { OverviewTab } from './OverviewTab';
import { PaymentsTab } from './PaymentsTab';
import { ProfitTab } from './ProfitTab';
import { ReconciliationTab } from './ReconciliationTab';
import { ReportsTab } from './ReportsTab';

const TABS = [
  'overview',
  'payments',
  'debtors',
  'cash',
  'expenses',
  'profit',
  'reconciliation',
  'reports',
] as const;
type Tab = (typeof TABS)[number];

/** Menejerga (docs/10 jadvali) — faqat to'lovlar va qarzdorlar. */
const PARTIAL_TABS: readonly Tab[] = ['payments', 'debtors'];
/** Davr tanlash kerak bo'lgan tablar. */
const WITH_PERIOD: readonly Tab[] = [
  'overview',
  'payments',
  'cash',
  'expenses',
  'profit',
  'reports',
];

const ICONS: Record<Tab, ReactNode> = {
  overview: <LayoutDashboard aria-hidden />,
  payments: <HandCoins aria-hidden />,
  debtors: <Scale aria-hidden />,
  cash: <Wallet aria-hidden />,
  expenses: <Receipt aria-hidden />,
  profit: <TrendingUp aria-hidden />,
  reconciliation: <FileSpreadsheet aria-hidden />,
  reports: <ChartColumn aria-hidden />,
};

/** Admin → Moliya (B17, docs/10 §A): 8 bo'lim; har biri rolga qarab. */
export function FinancePage() {
  const { t } = useTranslation();
  const access = useFinanceAccess();
  const tabs = access.view === 'full' ? TABS : PARTIAL_TABS;
  const [tab, setTab] = useState<Tab>(tabs[0] ?? 'payments');
  const [period, setPeriod] = useState<Period>(defaultPeriod);

  return (
    <>
      <PageHeader title={t('finance.title')} subtitle={t('finance.subtitle')} />
      <PageBody className="space-y-4">
        <Tabs
          value={tab}
          onValueChange={(v) => {
            const next = tabs.find((x) => x === v);
            if (next) setTab(next);
          }}
        >
          <TabsList aria-label={t('finance.title')}>
            {tabs.map((x) => (
              <TabsTrigger key={x} value={x}>
                {ICONS[x]}
                {t(`finance.tabs.${x}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {WITH_PERIOD.includes(tab) ? <PeriodBar value={period} onChange={setPeriod} /> : null}
        <div role="tabpanel" aria-label={t(`finance.tabs.${tab}`)}>
          {tab === 'overview' ? (
            <OverviewTab period={period} />
          ) : tab === 'payments' ? (
            <PaymentsTab period={period} />
          ) : tab === 'debtors' ? (
            <DebtorsTab />
          ) : tab === 'cash' ? (
            <CashTab period={period} />
          ) : tab === 'expenses' ? (
            <ExpensesTab period={period} />
          ) : tab === 'profit' ? (
            <ProfitTab period={period} />
          ) : tab === 'reconciliation' ? (
            <ReconciliationTab />
          ) : (
            <ReportsTab period={period} />
          )}
        </div>
      </PageBody>
    </>
  );
}
