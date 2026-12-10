import { useSession } from '@barff/core';
import { BOARD_REPORTS, formatMoney, type BoardReport, type ReportView } from '@barff/shared';
import { Card, EmptyState, PageBody, PageHeader, Select, cn } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { ChartColumn } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Period } from '../finance/api';
import { ExportButtons, PeriodBar, QueryState } from '../finance/common';
import { defaultPeriod } from '../finance/format';
import { reportFilePath, reportQuery } from './api';

/** Hisobotlar (ROADMAP B18): sotuv, mahsulot, diler, kuryer samaradorligi, qarzlar — Excel/PDF. */
export function ReportsPage() {
  const { t } = useTranslation();
  const session = useSession();
  const [kind, setKind] = useState<BoardReport>('sales-daily');
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const q = useQuery(reportQuery(session, kind, period));
  const name = `${kind}-${period.from}-${period.to}`;
  return (
    <>
      <PageHeader
        title={t('board.reports.title')}
        subtitle={t('board.reports.subtitle')}
        actions={
          <ExportButtons
            pdf={reportFilePath(kind, period, 'pdf')}
            xlsx={reportFilePath(kind, period, 'xlsx')}
            name={name}
          />
        }
      />
      <PageBody className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <Select
            label={t('board.reports.kind')}
            value={kind}
            onValueChange={(v) => {
              const next = BOARD_REPORTS.find((x) => x === v);
              if (next) setKind(next);
            }}
            options={BOARD_REPORTS.map((r) => ({ value: r, label: t(`board.reports.kinds.${r}`) }))}
            className="w-64"
          />
          {kind === 'debts' ? null : <PeriodBar value={period} onChange={setPeriod} />}
        </div>
        <QueryState
          pending={q.isPending}
          error={q.isError ? q.error : null}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        >
          {() => (q.data ? <ReportTable view={q.data} /> : null)}
        </QueryState>
      </PageBody>
    </>
  );
}

function cellText(view: ReportView, i: number, v: string | number | null): string {
  if (v === null) return '—';
  if (typeof v === 'number')
    return view.money.includes(i) ? formatMoney(v) : v.toLocaleString('ru-RU');
  return v;
}

function ReportTable({ view }: { view: ReportView }) {
  const { t } = useTranslation();
  if (view.rows.length === 0) {
    return (
      <EmptyState
        icon={<ChartColumn aria-hidden />}
        title={t('board.reports.empty')}
        description={view.subtitle}
      />
    );
  }
  const align = (i: number) => (view.columns[i]?.align === 'right' ? 'text-right' : 'text-left');
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-b border-border px-4 py-3">
        <h2 className="font-heading text-base font-bold">{view.title}</h2>
        <p className="text-xs text-3">{view.subtitle}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-sm">
          <thead className="bg-surface-2 text-xs text-2">
            <tr>
              {view.columns.map((c, i) => (
                <th key={i} scope="col" className={cn('px-4 py-2 font-semibold', align(i))}>
                  {c.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {view.rows.map((r, ri) => (
              <tr key={ri} className="hover:bg-surface-2/60">
                {r.map((v, i) => (
                  <td key={i} className={cn('px-4 py-2 tabular-nums', align(i))}>
                    {cellText(view, i, v)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {view.totals ? (
            <tfoot className="border-t-2 border-border bg-surface-2 font-semibold">
              <tr>
                {view.totals.map((v, i) => (
                  <td key={i} className={cn('px-4 py-2 tabular-nums', align(i))}>
                    {v === null ? '' : cellText(view, i, v)}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </Card>
  );
}
