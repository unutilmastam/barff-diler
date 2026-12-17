import { errorMessage, useSession } from '@barff/core';
import { InvoiceSheet } from '@barff/core/receipt';
import { formatAmount, invoiceRegisterSchema, type InvoiceListItem } from '@barff/shared';
import {
  Card,
  EmptyState,
  ErrorState,
  Icon,
  Money,
  PageBody,
  PageHeader,
  Skeleton,
  buttonClass,
  cn,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Boxes, FileStack, Store, Wallet } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { tashkentDay } from '../dispatch/api';
import type { Period } from '../finance/api';
import { ExportButtons, PeriodBar } from '../finance/common';

const DATE_TIME = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Tashkent',
});

/**
 * B77: nakladnoylar reestri — zavod direktoriga hisobot. Kun/davr: nechta nakladnoy, nechta
 * magazin, necha blok, qancha summa; mahsulot bo'yicha jami; ro'yxat. PDF va Excel.
 */
export function RegisterPage() {
  const { t } = useTranslation();
  const session = useSession();
  const today = tashkentDay();
  const [period, setPeriod] = useState<Period>({ from: today, to: today });
  const [open, setOpen] = useState<InvoiceListItem | null>(null);
  const qs = `from=${period.from}&to=${period.to}`;
  const q = useQuery({
    queryKey: ['invoices', 'register', period.from, period.to],
    queryFn: ({ signal }) =>
      session.request(`/invoices/register?${qs}`, invoiceRegisterSchema, { signal }),
  });
  const name = `nakladnoy-reestr-${period.from}${period.from === period.to ? '' : `_${period.to}`}`;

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
        title={t('invoices.loadError')}
        description={errorMessage(t, q.error)}
        retryLabel={t('common.retry')}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      />
    );
  } else if (q.data.invoices.length === 0) {
    body = (
      <EmptyState
        icon={<Icon.SetInvoice aria-hidden />}
        title={t('invoices.registerEmpty')}
        description={t('invoices.registerEmptyHint')}
      />
    );
  } else {
    const r = q.data;
    body = (
      <>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4" aria-live="polite">
          <Tile icon={<FileStack aria-hidden />} label={t('invoices.kpiInvoices')}>
            {r.totals.invoices}
          </Tile>
          <Tile icon={<Store aria-hidden />} label={t('invoices.kpiShops')}>
            {r.totals.shops}
          </Tile>
          <Tile icon={<Boxes aria-hidden />} label={t('invoices.kpiPacks')}>
            {r.totals.packs}
          </Tile>
          <Tile icon={<Wallet aria-hidden />} label={t('invoices.kpiSum')}>
            <Money value={r.totals.sum} />
          </Tile>
        </div>

        <Card className="flex flex-col gap-2">
          <h2 className="font-heading text-md font-bold">{t('invoices.byProduct')}</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[28rem] text-sm">
              <thead className="text-left text-xs text-3">
                <tr className="border-b border-border">
                  <th className="py-2 pr-2 font-semibold">{t('invoices.colProduct')}</th>
                  <th className="py-2 pr-2 text-right font-semibold">{t('invoices.colPacks')}</th>
                  <th className="py-2 pr-2 text-right font-semibold">{t('invoices.colBonus')}</th>
                  <th className="py-2 text-right font-semibold">{t('invoices.colSum')}</th>
                </tr>
              </thead>
              <tbody>
                {r.products.map((p) => (
                  <tr key={p.productId} className="border-b border-border/60 last:border-0">
                    <td className="py-2 pr-2 font-medium">
                      {p.name} {formatAmount(p.volumeMl, p.measureUnit)}
                    </td>
                    <td className="py-2 pr-2 text-right font-bold tabular-nums">
                      {p.packs}
                      {p.loose > 0 ? <span className="font-normal text-3"> +{p.loose}</span> : null}
                    </td>
                    <td className="py-2 pr-2 text-right text-success tabular-nums">
                      {p.bonusPacks > 0 ? `+${String(p.bonusPacks)}` : '—'}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      <Money value={p.sum} suffix={false} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="flex flex-col gap-2">
          <h2 className="font-heading text-md font-bold">
            {t('invoices.listTitle', { count: r.invoices.length })}
          </h2>
          <ul className="flex flex-col divide-y divide-border">
            {r.invoices.map((i) => (
              <li key={i.orderId}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(i);
                  }}
                  className="flex min-h-12 w-full items-center gap-3 py-2 text-left hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
                >
                  <span className="w-14 shrink-0 font-display font-extrabold text-primary tabular-nums">
                    № {i.invoiceNo}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{i.shopName}</span>
                    <span className="block truncate text-xs text-3 tabular-nums">
                      {DATE_TIME.format(new Date(i.createdAt))} ·{' '}
                      {t('units.packs', { count: i.packs })}
                      {i.agentName ? ` · ${i.agentName}` : ''}
                    </span>
                  </span>
                  <Money value={i.total} className="shrink-0 text-sm font-bold" />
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
        title={t('invoices.register')}
        leading={
          <Link
            to="/invoices"
            aria-label={t('invoices.title')}
            className={cn(buttonClass('ghost'), 'size-11 shrink-0 px-0')}
          >
            <ArrowLeft aria-hidden className="size-5" />
          </Link>
        }
        actions={
          <ExportButtons
            pdf={`/invoices/register?${qs}&format=pdf`}
            xlsx={`/invoices/register?${qs}&format=xlsx`}
            name={name}
          />
        }
      />
      <PageBody className="mx-auto flex w-full max-w-4xl min-w-0 flex-col gap-4">
        <PeriodBar value={period} onChange={setPeriod} initialPreset="today" />
        {body}
      </PageBody>
      {open ? (
        <InvoiceSheet
          orderId={open.orderId}
          number={String(open.invoiceNo)}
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
