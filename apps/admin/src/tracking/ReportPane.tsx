import { errorMessage, useSession } from '@barff/core';
import { Card, EmptyState, ErrorState, Input, Skeleton } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { ChartColumn } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { tashkentDay } from '../dispatch/api';
import { reportQuery } from './api';
import { useTrackingFormat } from './format';

/** Hisobot (docs/11 §6): davr bo'yicha har kuryer — km, harakat/to'xtash, yetkazishlar. */
export function ReportPane() {
  const { t } = useTranslation();
  const f = useTrackingFormat();
  const session = useSession();
  const [from, setFrom] = useState(() => tashkentDay(-6));
  const [to, setTo] = useState(() => tashkentDay());
  const tooLong = Date.parse(to) - Date.parse(from) > 30 * 86_400_000;
  const q = useQuery({ ...reportQuery(session, from, to), enabled: from <= to && !tooLong });

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <Input
          type="date"
          label={t('tracking.report.from')}
          value={from}
          max={to}
          onChange={(e) => {
            if (e.target.value) setFrom(e.target.value);
          }}
        />
        <Input
          type="date"
          label={t('tracking.report.to')}
          value={to}
          min={from}
          max={tashkentDay()}
          error={tooLong ? t('tracking.report.tooLong') : undefined}
          onChange={(e) => {
            if (e.target.value) setTo(e.target.value);
          }}
        />
      </div>
      {tooLong ? null : q.isPending ? (
        <Skeleton className="h-48 w-full" aria-busy="true" />
      ) : q.isError ? (
        <ErrorState
          title={t('tracking.loadError')}
          description={errorMessage(t, q.error)}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        />
      ) : q.data.items.length === 0 ? (
        <EmptyState
          icon={<ChartColumn aria-hidden />}
          title={t('tracking.report.empty.title')}
          description={t('tracking.report.empty.text')}
        />
      ) : (
        <Card padding="none" className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="bg-surface-2 text-left text-xs text-2">
              <tr>
                <th className="p-3 font-semibold">{t('tracking.report.name')}</th>
                <th className="p-3 text-right font-semibold">{t('tracking.report.days')}</th>
                <th className="p-3 text-right font-semibold">{t('tracking.report.km')}</th>
                <th className="p-3 text-right font-semibold">{t('tracking.report.moving')}</th>
                <th className="p-3 text-right font-semibold">{t('tracking.report.stopped')}</th>
                <th className="p-3 text-right font-semibold">{t('tracking.report.delivered')}</th>
                <th className="p-3 text-right font-semibold">{t('tracking.report.failed')}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {q.data.items.map((r) => (
                <tr key={r.courierId} className="border-t border-border">
                  <td className="p-3 font-semibold">{r.name}</td>
                  <td className="p-3 text-right">{r.days}</td>
                  <td className="p-3 text-right">{f.km(r.distanceKm)}</td>
                  <td className="p-3 text-right">{f.duration(r.movingSec)}</td>
                  <td className="p-3 text-right">{f.duration(r.stoppedSec)}</td>
                  <td className="p-3 text-right">{r.delivered}</td>
                  <td className="p-3 text-right">{r.failed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
