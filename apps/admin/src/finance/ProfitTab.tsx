import { useSession } from '@barff/core';
import { formatMoney, type Profit } from '@barff/shared';
import { Card, DataTable, Money, cn, type ColumnDef } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { AlertTriangle, TrendingUp, UsersRound } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { profitQuery, type Period } from './api';
import { QueryState } from './common';

type ProductRow = Profit['byProduct'][number];

/**
 * Foyda (docs/10 §A6): tushum − tannarx − xarajat. Tannarx kiritilmagan mahsulot bo'lsa —
 * foyda taxmin qilinmaydi, qaysi mahsulotda yo'qligi ko'rsatiladi.
 */
export function ProfitTab({ period }: { period: Period }) {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const q = useQuery(profitQuery(session, period));
  const columns = useMemo<ColumnDef<ProductRow>[]>(
    () => [
      {
        id: 'name',
        accessorFn: (p) => p.name,
        header: t('finance.profit.product'),
        meta: { label: t('finance.profit.product') },
        enableHiding: false,
        cell: ({ row }) => <span className="font-semibold">{row.original.name}</span>,
      },
      {
        id: 'packs',
        accessorFn: (p) => p.packs,
        header: t('finance.profit.packs'),
        meta: { label: t('finance.profit.packs'), align: 'right' },
      },
      {
        id: 'revenue',
        accessorFn: (p) => p.revenue,
        header: t('finance.profit.revenue'),
        meta: { label: t('finance.profit.revenue'), align: 'right' },
        cell: ({ row }) => (
          <span className="tabular-nums">{formatMoney(row.original.revenue)}</span>
        ),
      },
      {
        id: 'cost',
        accessorFn: (p) => p.cost ?? -1,
        header: t('finance.profit.cost'),
        meta: { label: t('finance.profit.cost'), align: 'right' },
        cell: ({ row }) => <Nullable v={row.original.cost} />,
      },
      {
        id: 'margin',
        accessorFn: (p) => p.margin ?? -1,
        header: t('finance.profit.margin'),
        meta: { label: t('finance.profit.margin'), align: 'right' },
        cell: ({ row }) => <Nullable v={row.original.margin} strong />,
      },
    ],
    [t],
  );

  return (
    <QueryState
      pending={q.isPending}
      error={q.isError ? q.error : null}
      onRetry={() => void q.refetch()}
      retrying={q.isFetching}
    >
      {() => {
        if (!q.data) return null;
        const p = q.data;
        return (
          <div className="flex flex-col gap-4">
            {p.costMissing.length > 0 ? (
              <Card padding="md" className="flex gap-3 border-warning bg-warning-soft">
                <AlertTriangle aria-hidden className="size-5 shrink-0 text-warning" />
                <div className="flex flex-col gap-1 text-sm">
                  <p className="font-semibold">{t('finance.profit.missingTitle')}</p>
                  <p className="text-2">{p.costMissing.map((m) => m.name).join(', ')}</p>
                  <button
                    type="button"
                    className="min-h-11 self-start font-semibold text-primary underline-offset-2 hover:underline"
                    onClick={() => void navigate({ to: '/products' })}
                  >
                    {t('finance.profit.missingAction')}
                  </button>
                </div>
              </Card>
            ) : null}
            <Card padding="lg" className="flex flex-col gap-2">
              <Line label={t('finance.profit.revenue')} v={p.revenue} />
              {p.discounts > 0 ? (
                <Line label={t('finance.profit.discounts')} v={p.discounts} muted />
              ) : null}
              <Line label={t('finance.profit.cost')} v={p.cost} minus />
              <Line label={t('finance.profit.gross')} v={p.gross} strong />
              <Line label={t('finance.profit.expenses')} v={p.expenses} minus />
              <div className="my-1 border-t border-border" />
              <Line label={t('finance.profit.net')} v={p.net} strong big />
            </Card>
            <section className="flex flex-col gap-3">
              <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                <TrendingUp aria-hidden className="size-4.5 text-3" />
                {t('finance.profit.byProduct')}
              </h2>
              <DataTable
                data={p.byProduct}
                columns={columns}
                getRowId={(r) => r.productId}
                searchable={false}
                emptyIcon={<TrendingUp aria-hidden />}
                emptyTitle={t('finance.profit.emptyTitle')}
                emptyDescription={t('finance.profit.emptyText')}
                renderCard={(r) => (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{r.name}</p>
                      <p className="text-xs text-3">
                        {t('finance.profit.packsValue', { count: r.packs })} ·{' '}
                        {formatMoney(r.revenue)}
                      </p>
                    </div>
                    <Nullable v={r.margin} strong />
                  </div>
                )}
              />
            </section>
            <Card padding="lg" className="flex flex-col gap-3">
              <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                <UsersRound aria-hidden className="size-4.5 text-3" />
                {t('finance.profit.byAgent')}
              </h2>
              {p.byAgent.length === 0 ? (
                <p className="text-sm text-3">{t('finance.profit.emptyText')}</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border">
                  {p.byAgent.map((a) => (
                    <li
                      key={a.agentId ?? 'none'}
                      className="flex items-center justify-between gap-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{a.name}</p>
                        <p className="text-xs text-3">
                          {t('finance.profit.orders', { count: a.orders })} ·{' '}
                          {t('finance.profit.paidValue', { sum: formatMoney(a.paid) })}
                        </p>
                      </div>
                      <Money value={a.revenue} className="font-semibold" />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        );
      }}
    </QueryState>
  );
}

function Nullable({ v, strong }: { v: number | null; strong?: boolean }) {
  if (v === null) return <span className="text-3">—</span>;
  return (
    <span className={cn('tabular-nums', strong && 'font-semibold', v < 0 && 'text-danger')}>
      {formatMoney(v)}
    </span>
  );
}

function Line({
  label,
  v,
  minus,
  strong,
  big,
  muted,
}: {
  label: string;
  v: number | null;
  minus?: boolean;
  strong?: boolean;
  big?: boolean;
  muted?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className={cn('flex items-baseline justify-between gap-3', big ? 'text-lg' : 'text-sm')}>
      <span className={cn(muted ? 'text-3' : 'text-2', strong && 'font-semibold text-1')}>
        {label}
      </span>
      {v === null ? (
        <span className="text-sm text-3">{t('finance.profit.notCounted')}</span>
      ) : (
        <span
          className={cn(
            'tabular-nums',
            strong && 'font-bold',
            big && 'font-display text-xl',
            v < 0 && 'text-danger',
            big && v > 0 && 'text-success',
          )}
        >
          {minus && v > 0 ? '−' : ''}
          {formatMoney(v)}
        </span>
      )}
    </div>
  );
}
