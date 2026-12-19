import { errorMessage, useSession } from '@barff/core';
import { InvoiceSheet } from '@barff/core/receipt';
import { bonusReportSchema, formatAmount, type BonusReportOrder } from '@barff/shared';
import { Card, EmptyState, ErrorState, PageBody, PageHeader, Skeleton } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, ClipboardList, Gift, Store } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Period } from '../finance/api';
import { ExportButtons, PeriodBar } from '../finance/common';
import { defaultPeriod } from '../finance/format';

const DATE_TIME = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Tashkent',
});

const label = (o: BonusReportOrder) => (o.invoiceNo != null ? String(o.invoiceNo) : o.number);

/**
 * B89: berilgan bonuslar — agent buyurtmada bergan har bir bonus shu yerga tushadi. Oy (davr)
 * bo'yicha jami blok, mahsulot bo'yicha, buyurtmalar ro'yxati va har biriga alohida bonus
 * nakladnoyi (asosiy nakladnoyda bonus yo'q). PDF va Excel reestr.
 */
export function BonusesPage() {
  const { t } = useTranslation();
  const session = useSession();
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const [open, setOpen] = useState<BonusReportOrder | null>(null);
  const qs = `from=${period.from}&to=${period.to}`;
  const q = useQuery({
    queryKey: ['bonuses', period.from, period.to],
    queryFn: ({ signal }) => session.request(`/bonuses?${qs}`, bonusReportSchema, { signal }),
  });
  const name = `bonus-reestr-${period.from}${period.from === period.to ? '' : `_${period.to}`}`;

  let body: ReactNode;
  if (q.isPending) {
    body = (
      <div className="grid gap-3" aria-busy="true">
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    );
  } else if (q.isError) {
    body = (
      <ErrorState
        title={t('bonuses.loadError')}
        description={errorMessage(t, q.error)}
        retryLabel={t('common.retry')}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      />
    );
  } else if (q.data.orders.length === 0) {
    body = (
      <EmptyState
        icon={<Gift aria-hidden />}
        title={t('bonuses.emptyTitle')}
        description={t('bonuses.emptyText')}
      />
    );
  } else {
    const r = q.data;
    body = (
      <>
        <div className="grid grid-cols-3 gap-2" aria-live="polite">
          <Tile icon={<Gift aria-hidden />} label={t('bonuses.kpiPacks')}>
            <span data-testid="bonus-total">{r.totals.packs}</span>
          </Tile>
          <Tile icon={<ClipboardList aria-hidden />} label={t('bonuses.kpiOrders')}>
            {r.totals.orders}
          </Tile>
          <Tile icon={<Store aria-hidden />} label={t('bonuses.kpiShops')}>
            {r.totals.shops}
          </Tile>
        </div>

        <Card className="flex flex-col gap-2">
          <h2 className="font-heading text-md font-bold">{t('bonuses.byProduct')}</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[20rem] text-sm">
              <thead className="text-left text-xs text-3">
                <tr className="border-b border-border">
                  <th className="py-2 pr-2 font-semibold">{t('bonuses.colProduct')}</th>
                  <th className="py-2 pr-2 text-right font-semibold">{t('bonuses.colOrders')}</th>
                  <th className="py-2 text-right font-semibold">{t('bonuses.colPacks')}</th>
                </tr>
              </thead>
              <tbody>
                {r.products.map((p) => (
                  <tr key={p.productId} className="border-b border-border/60 last:border-0">
                    <td className="py-2 pr-2 font-medium">
                      {p.name} {formatAmount(p.volumeMl, p.measureUnit)}
                    </td>
                    <td className="py-2 pr-2 text-right text-2 tabular-nums">{p.orders}</td>
                    <td className="py-2 text-right font-bold text-success tabular-nums">
                      +{p.packs}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="flex flex-col gap-2">
          <h2 className="font-heading text-md font-bold">
            {t('bonuses.listTitle', { count: r.orders.length })}
          </h2>
          <ul className="flex flex-col divide-y divide-border">
            {r.orders.map((o) => (
              <li key={o.orderId}>
                <button
                  type="button"
                  aria-label={`${t('bonuses.openInvoice')} № ${label(o)}`}
                  onClick={() => {
                    setOpen(o);
                  }}
                  className="flex min-h-12 w-full items-center gap-3 py-2 text-left hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
                >
                  <span className="w-14 shrink-0 font-display font-extrabold text-primary tabular-nums">
                    № {label(o)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{o.shopName}</span>
                    <span className="block truncate text-xs text-3">
                      {o.lines
                        .map((l) => `${l.name} ${formatAmount(l.volumeMl, l.measureUnit)}`)
                        .join(', ')}
                    </span>
                    <span className="block truncate text-xs text-3 tabular-nums">
                      {DATE_TIME.format(new Date(o.createdAt))}
                      {o.agentName ? ` · ${o.agentName}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 font-bold text-success tabular-nums">
                    +{t('units.packs', { count: o.packs })}
                  </span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-3" />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={t('bonuses.title')}
        actions={
          <ExportButtons
            pdf={`/bonuses?${qs}&format=pdf`}
            xlsx={`/bonuses?${qs}&format=xlsx`}
            name={name}
          />
        }
      />
      <PageBody className="mx-auto flex w-full max-w-4xl min-w-0 flex-col gap-4">
        <PeriodBar value={period} onChange={setPeriod} initialPreset="month" />
        {body}
      </PageBody>
      {open ? (
        <InvoiceSheet
          bonus
          orderId={open.orderId}
          number={label(open)}
          onClose={() => {
            setOpen(null);
          }}
        />
      ) : null}
    </>
  );
}

function Tile({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-1">
      <span className="flex items-center gap-1.5 text-xs text-3 [&_svg]:size-4 [&_svg]:text-primary">
        {icon}
        {label}
      </span>
      <span className="font-display text-xl font-extrabold tabular-nums">{children}</span>
    </Card>
  );
}
