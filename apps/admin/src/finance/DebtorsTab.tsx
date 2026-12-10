import { errorMessage, useSession } from '@barff/core';
import { DEBTOR_FILTERS, formatMoney, type Debtor, type DebtorFilter } from '@barff/shared';
import {
  Button,
  Chip,
  DataTable,
  Dialog,
  IconButton,
  Input,
  Money,
  MoneyInput,
  Sheet,
  Switch,
  cn,
  toast,
  type ColumnDef,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, HandCoins, Lock, Scale, Settings2, SlidersHorizontal } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FINANCE_KEY,
  debtorsQuery,
  remindDebtor,
  saveSettings,
  setDebtorLimit,
  settingsQuery,
} from './api';
import { QueryState } from './common';
import { fmtDate, useFinanceAccess } from './format';
import { ReceiveForm } from './PaymentsTab';

/** Qarzdorlar (docs/10 §A3): muddati o'tgan, limitdan oshgan, bloklangan; eslatma, limit. */
export function DebtorsTab() {
  const { t } = useTranslation();
  const session = useSession();
  const access = useFinanceAccess();
  const [filter, setFilter] = useState<DebtorFilter>('all');
  const [search, setSearch] = useState('');
  const q = useQuery(debtorsQuery(session, filter, useDeferredValue(search.trim())));
  const [limitFor, setLimitFor] = useState<Debtor | null>(null);
  const [payFor, setPayFor] = useState<Debtor | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const remind = useMutation({
    mutationFn: (d: Debtor) => remindDebtor(session, d.shopId),
    onSuccess: () => {
      toast.success(t('finance.debtors.reminded'));
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  const actions = (d: Debtor) => (
    <div className="flex justify-end gap-1">
      {access.receive ? (
        <IconButton
          label={t('finance.pay.receive')}
          icon={<HandCoins />}
          variant="ghost"
          onClick={(e) => {
            e.stopPropagation();
            setPayFor(d);
          }}
        />
      ) : null}
      {access.receive ? (
        <IconButton
          label={t('finance.debtors.remind')}
          icon={<BellRing />}
          variant="ghost"
          loading={remind.isPending && remind.variables.shopId === d.shopId}
          onClick={(e) => {
            e.stopPropagation();
            remind.mutate(d);
          }}
        />
      ) : null}
      {access.limit ? (
        <IconButton
          label={t('finance.debtors.limit')}
          icon={<SlidersHorizontal />}
          variant="ghost"
          onClick={(e) => {
            e.stopPropagation();
            setLimitFor(d);
          }}
        />
      ) : null}
    </div>
  );

  const columns = useMemo<ColumnDef<Debtor>[]>(
    () => [
      {
        id: 'shop',
        accessorFn: (d) => `${d.shopName} ${d.ownerName} ${d.phone}`,
        header: t('finance.pay.shop'),
        meta: { label: t('finance.pay.shop') },
        enableHiding: false,
        cell: ({ row }) => <ShopCell d={row.original} />,
      },
      {
        id: 'agent',
        accessorFn: (d) => d.agentName ?? '',
        header: t('finance.debtors.agent'),
        meta: { label: t('finance.debtors.agent') },
      },
      {
        id: 'days',
        accessorFn: (d) => d.oldestDays ?? -1,
        header: t('finance.debtors.days'),
        meta: { label: t('finance.debtors.days'), align: 'right' },
        cell: ({ row }) => <DaysCell d={row.original} />,
      },
      {
        id: 'lastPay',
        accessorFn: (d) => d.lastPaymentAt ?? '',
        header: t('finance.debtors.lastPay'),
        meta: { label: t('finance.debtors.lastPay') },
        cell: ({ row }) =>
          row.original.lastPaymentAt ? (
            <span className="text-xs text-2">{fmtDate(row.original.lastPaymentAt)}</span>
          ) : (
            <span className="text-xs text-3">—</span>
          ),
      },
      {
        id: 'limit',
        accessorFn: (d) => d.creditLimit,
        header: t('finance.limit'),
        meta: { label: t('finance.limit'), align: 'right' },
        cell: ({ row }) => (
          <span className={cn('tabular-nums', row.original.overLimit ? 'text-danger' : 'text-2')}>
            {formatMoney(row.original.creditLimit)}
          </span>
        ),
      },
      {
        id: 'debt',
        accessorFn: (d) => d.debt,
        header: t('finance.debtors.debt'),
        meta: { label: t('finance.debtors.debt'), align: 'right' },
        cell: ({ row }) => <Money value={row.original.debt} className="font-bold text-danger" />,
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => actions(row.original),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, access.receive, access.limit, remind.isPending],
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {DEBTOR_FILTERS.map((f) => (
          <Chip
            key={f}
            selected={filter === f}
            onSelectedChange={() => {
              setFilter(f);
            }}
          >
            {t(`finance.debtors.filter.${f}`)}
          </Chip>
        ))}
        {access.limit ? (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            iconLeft={<Settings2 aria-hidden />}
            onClick={() => {
              setSettingsOpen(true);
            }}
          >
            {t('finance.settings.title')}
          </Button>
        ) : null}
      </div>
      <Input
        type="search"
        aria-label={t('finance.debtors.search')}
        placeholder={t('finance.debtors.search')}
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
        }}
      />
      <QueryState
        pending={q.isPending}
        error={q.isError ? q.error : null}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      >
        {() => (
          <>
            {q.data && q.data.items.length > 0 ? (
              <p className="text-sm text-2">
                {t('finance.debtors.summary', {
                  count: q.data.items.length,
                  sum: formatMoney(q.data.totalDebt),
                })}
                {q.data.overdueDebt > 0 ? (
                  <span className="ml-2 font-semibold text-danger">
                    {t('finance.kpi.overdue', { sum: formatMoney(q.data.overdueDebt) })}
                  </span>
                ) : null}
              </p>
            ) : null}
            <DataTable
              data={q.data?.items ?? []}
              columns={columns}
              getRowId={(d) => d.shopId}
              searchable={false}
              emptyIcon={<Scale aria-hidden />}
              emptyTitle={t('finance.debtors.emptyTitle')}
              emptyDescription={t('finance.debtors.emptyText')}
              renderCard={(d) => (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <ShopCell d={d} />
                    <Money value={d.debt} className="shrink-0 font-bold text-danger" />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-2">
                    <DaysCell d={d} />
                    <span>
                      {t('finance.limit')}: {formatMoney(d.creditLimit)}
                    </span>
                  </div>
                  {actions(d)}
                </div>
              )}
            />
          </>
        )}
      </QueryState>
      <LimitDialog
        key={limitFor?.shopId ?? ''}
        debtor={limitFor}
        onClose={() => {
          setLimitFor(null);
        }}
      />
      <Sheet
        open={payFor !== null}
        onOpenChange={(o) => {
          if (!o) setPayFor(null);
        }}
        title={t('finance.pay.receiveTitle')}
        description={payFor?.shopName}
      >
        {payFor ? (
          <ReceiveForm
            shopId={payFor.shopId}
            onDone={() => {
              setPayFor(null);
            }}
          />
        ) : null}
      </Sheet>
      {settingsOpen ? (
        <SettingsDialog
          onClose={() => {
            setSettingsOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function ShopCell({ d }: { d: Debtor }) {
  const { t } = useTranslation();
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 truncate font-semibold">
        {d.creditBlocked ? (
          <Lock
            aria-label={t('finance.debtors.blocked')}
            className="size-3.5 shrink-0 text-danger"
          />
        ) : null}
        <span className="truncate">{d.shopName}</span>
      </p>
      <p className="truncate text-xs text-3">
        {d.ownerName} · {d.phone} · {d.district}
      </p>
    </div>
  );
}

function DaysCell({ d }: { d: Debtor }) {
  const { t } = useTranslation();
  if (d.oldestDays === null) return <span className="text-xs text-3">—</span>;
  return (
    <span
      className={cn(
        'rounded-sm px-1.5 py-0.5 text-xs font-semibold tabular-nums',
        d.overdue ? 'bg-danger-soft text-danger' : 'bg-surface-2 text-2',
      )}
    >
      {t('finance.debtors.daysValue', { count: d.oldestDays })}
    </span>
  );
}

function LimitDialog({ debtor, onClose }: { debtor: Debtor | null; onClose: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [limit, setLimit] = useState<number | null>(debtor?.creditLimit ?? null);
  const [blocked, setBlocked] = useState(debtor?.creditBlocked ?? false);
  const m = useMutation({
    mutationFn: () =>
      setDebtorLimit(session, debtor?.shopId ?? '', {
        creditLimit: limit ?? 0,
        creditBlocked: blocked,
      }),
    onSuccess: () => {
      toast.success(t('finance.saved'));
      void qc.invalidateQueries({ queryKey: FINANCE_KEY });
      onClose();
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });
  return (
    <Dialog
      open={debtor !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('finance.debtors.limitTitle')}
      description={debtor?.shopName}
      footer={
        <Button
          onClick={() => {
            m.mutate();
          }}
          loading={m.isPending}
        >
          {t('finance.save')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <MoneyInput label={t('finance.limit')} value={limit} onValueChange={setLimit} />
        <label className="flex min-h-11 items-center justify-between gap-3">
          <span>
            <span className="block font-semibold">{t('finance.debtors.block')}</span>
            <span className="block text-xs text-3">{t('finance.debtors.blockHint')}</span>
          </span>
          <Switch checked={blocked} onCheckedChange={setBlocked} />
        </label>
      </div>
    </Dialog>
  );
}

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const q = useQuery(settingsQuery(session));
  // null — foydalanuvchi hali o'zgartirmagan: serverdagi qiymat ko'rsatiladi.
  const [termEdit, setTerm] = useState<string | null>(null);
  const [blockEdit, setBlock] = useState<string | null>(null);
  const term = termEdit ?? (q.data ? String(q.data.creditTermDays) : '');
  const block =
    blockEdit ?? (q.data?.creditBlockDays == null ? '' : String(q.data.creditBlockDays));
  const m = useMutation({
    mutationFn: () =>
      saveSettings(session, {
        creditTermDays: Math.max(1, Number(term) || 14),
        creditBlockDays: block.trim() === '' ? null : Math.max(1, Number(block)),
      }),
    onSuccess: () => {
      toast.success(t('finance.saved'));
      void qc.invalidateQueries({ queryKey: FINANCE_KEY });
      onClose();
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('finance.settings.title')}
      footer={
        <Button
          disabled={q.isPending}
          loading={m.isPending}
          onClick={() => {
            m.mutate();
          }}
        >
          {t('finance.save')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          label={t('finance.settings.term')}
          hint={t('finance.settings.termHint')}
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
          }}
        />
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          label={t('finance.settings.blockDays')}
          hint={t('finance.settings.blockDaysHint')}
          value={block}
          onChange={(e) => {
            setBlock(e.target.value);
          }}
        />
      </div>
    </Dialog>
  );
}
