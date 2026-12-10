import { FINANCE_REPORTS, type FinanceReport } from '@barff/shared';
import { Card } from '@barff/ui';
import { AlarmClock, Banknote, ChartColumn, Receipt, Store, TrendingUp, Truck } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { reportPath, type Period } from './api';
import { ExportButtons } from './common';

const ICON: Record<FinanceReport, ReactNode> = {
  'cash-daily': <Banknote aria-hidden />,
  revenue: <ChartColumn aria-hidden />,
  shops: <Store aria-hidden />,
  aging: <AlarmClock aria-hidden />,
  expenses: <Receipt aria-hidden />,
  'courier-cash': <Truck aria-hidden />,
  profit: <TrendingUp aria-hidden />,
};

/** Hisobotlar (docs/10 §A8): tanlangan davr bo'yicha PDF yoki Excel. */
export function ReportsTab({ period }: { period: Period }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {FINANCE_REPORTS.map((kind) => (
        <Card key={kind} padding="md" className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-md bg-primary-soft text-primary [&_svg]:size-5">
            {ICON[kind]}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{t(`finance.reports.${kind}.title`)}</p>
            <p className="text-xs text-3">{t(`finance.reports.${kind}.text`)}</p>
          </div>
          <ExportButtons
            name={`${kind}-${period.from}-${period.to}`}
            pdf={reportPath(kind, period, 'pdf')}
            xlsx={reportPath(kind, period, 'xlsx')}
          />
        </Card>
      ))}
    </div>
  );
}
