import { useSession } from '@barff/core';
import { formatMoney, type Reconciliation } from '@barff/shared';
import {
  Card,
  Combobox,
  DataTable,
  EmptyState,
  Input,
  Skeleton,
  cn,
  type ColumnDef,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { tashkentDay } from '../dispatch/api';
import { reconciliationPath, reconciliationQuery, shopOptionsQuery, type Period } from './api';
import { ExportButtons, QueryState } from './common';
import { fmtDateTime } from './format';

type Row = Reconciliation['rows'][number];

/** Akt-sverka (docs/10 §A7): magazin + davr → boshlang'ich qoldiq, harakatlar, yakun; PDF/Excel. */
export function ReconciliationTab() {
  const { t } = useTranslation();
  const session = useSession();
  const shops = useQuery(shopOptionsQuery(session));
  const [shopId, setShopId] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>(() => ({
    from: `${tashkentDay().slice(0, 5)}01-01`,
    to: tashkentDay(),
  }));
  const q = useQuery(reconciliationQuery(session, shopId, period));
  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        id: 'date',
        accessorFn: (r) => r.date,
        header: t('finance.pay.date'),
        meta: { label: t('finance.pay.date') },
        cell: ({ row }) => (
          <span className="text-xs text-2 tabular-nums">{fmtDateTime(row.original.date)}</span>
        ),
      },
      {
        id: 'kind',
        accessorFn: (r) => r.kind,
        header: t('finance.rec.kind'),
        meta: { label: t('finance.rec.kind') },
        cell: ({ row }) => t(`finance.rec.kinds.${row.original.kind}`),
      },
      {
        id: 'ref',
        accessorFn: (r) => r.ref,
        header: t('finance.rec.ref'),
        meta: { label: t('finance.rec.ref') },
      },
      {
        id: 'debit',
        accessorFn: (r) => r.debit,
        header: t('finance.rec.debit'),
        meta: { label: t('finance.rec.debit'), align: 'right' },
        cell: ({ row }) => (row.original.debit ? formatMoney(row.original.debit) : ''),
      },
      {
        id: 'credit',
        accessorFn: (r) => r.credit,
        header: t('finance.rec.credit'),
        meta: { label: t('finance.rec.credit'), align: 'right' },
        cell: ({ row }) => (row.original.credit ? formatMoney(row.original.credit) : ''),
      },
      {
        id: 'balance',
        accessorFn: (r) => r.balance,
        header: t('finance.rec.balance'),
        meta: { label: t('finance.rec.balance'), align: 'right' },
        cell: ({ row }) => <Balance v={row.original.balance} />,
      },
    ],
    [t],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto_auto]">
        {shops.isPending ? (
          <Skeleton className="h-12 w-full" />
        ) : (
          <Combobox
            label={t('finance.pay.shop')}
            value={shopId}
            onValueChange={setShopId}
            placeholder={t('finance.pay.pickShop')}
            searchPlaceholder={t('finance.pay.searchShop')}
            emptyText={t('finance.pay.noShops')}
            options={(shops.data?.items ?? []).map((s) => ({
              value: s.id,
              label: s.name,
              description: s.ownerFullName,
            }))}
          />
        )}
        <Input
          type="date"
          label={t('finance.period.from')}
          value={period.from}
          max={period.to}
          onChange={(e) => {
            if (e.target.value) setPeriod((p) => ({ ...p, from: e.target.value }));
          }}
        />
        <Input
          type="date"
          label={t('finance.period.to')}
          value={period.to}
          min={period.from}
          max={tashkentDay()}
          onChange={(e) => {
            if (e.target.value) setPeriod((p) => ({ ...p, to: e.target.value }));
          }}
        />
      </div>
      {shopId === null ? (
        <EmptyState
          icon={<FileSpreadsheet aria-hidden />}
          title={t('finance.rec.pickTitle')}
          description={t('finance.rec.pickText')}
        />
      ) : (
        <QueryState
          pending={q.isPending}
          error={q.isError ? q.error : null}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        >
          {() =>
            q.data ? (
              <>
                <Card padding="md" className="flex flex-wrap items-center justify-between gap-3">
                  <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                    <Stat label={t('finance.rec.opening')} node={<Balance v={q.data.opening} />} />
                    <Stat label={t('finance.rec.debit')} node={formatMoney(q.data.totalDebit)} />
                    <Stat label={t('finance.rec.credit')} node={formatMoney(q.data.totalCredit)} />
                    <Stat label={t('finance.rec.closing')} node={<Balance v={q.data.closing} />} />
                  </div>
                  <ExportButtons
                    name={`akt-sverka-${q.data.shop.name}`}
                    pdf={reconciliationPath(shopId, period, 'pdf')}
                    xlsx={reconciliationPath(shopId, period, 'xlsx')}
                  />
                </Card>
                <DataTable
                  data={q.data.rows}
                  columns={columns}
                  getRowId={(r) => `${r.date}-${r.ref}-${String(r.balance)}`}
                  searchable={false}
                  emptyIcon={<FileSpreadsheet aria-hidden />}
                  emptyTitle={t('finance.rec.emptyTitle')}
                  renderCard={(r) => (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">
                          {t(`finance.rec.kinds.${r.kind}`)} · {r.ref}
                        </p>
                        <p className="text-xs text-3">{fmtDateTime(r.date)}</p>
                      </div>
                      <div className="flex flex-col items-end text-sm">
                        <span
                          className={cn(
                            'font-semibold tabular-nums',
                            r.debit ? 'text-danger' : 'text-success',
                          )}
                        >
                          {r.debit ? `−${formatMoney(r.debit)}` : `+${formatMoney(r.credit)}`}
                        </span>
                        <Balance v={r.balance} small />
                      </div>
                    </div>
                  )}
                />
              </>
            ) : null
          }
        </QueryState>
      )}
    </div>
  );
}

function Stat({ label, node }: { label: string; node: ReactNode }) {
  return (
    <div>
      <p className="text-xs text-3">{label}</p>
      <p className="font-semibold tabular-nums">{node}</p>
    </div>
  );
}

/** Qoldiq: manfiy — qarz (qizil), musbat — avans (yashil). */
function Balance({ v, small }: { v: number; small?: boolean }) {
  const { t } = useTranslation();
  return (
    <span
      className={cn(
        'tabular-nums',
        small ? 'text-xs' : 'font-semibold',
        v < 0 ? 'text-danger' : v > 0 ? 'text-success' : 'text-2',
      )}
    >
      {v < 0
        ? t('finance.rec.debt', { sum: formatMoney(-v) })
        : v > 0
          ? t('finance.rec.advance', { sum: formatMoney(v) })
          : '0'}
    </span>
  );
}
