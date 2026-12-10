import { errorMessage, openPdf, useSession } from '@barff/core';
import {
  RECEIVE_METHODS,
  allocateFifo,
  formatMoney,
  type Payment,
  type PaymentInput,
  type ReceiveMethod,
} from '@barff/shared';
import {
  Button,
  Card,
  Chip,
  Combobox,
  ConfirmDialog,
  DataTable,
  IconButton,
  Money,
  MoneyInput,
  Select,
  Sheet,
  Skeleton,
  Textarea,
  cn,
  toast,
  type ColumnDef,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, HandCoins, Plus, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FINANCE_KEY,
  accountsQuery,
  paymentsQuery,
  receivePayment,
  reversePayment,
  shopDebtQuery,
  shopOptionsQuery,
  type Period,
} from './api';
import { QueryState } from './common';
import { fmtDate, fmtDateTime, useFinanceAccess } from './format';

/** To'lovlar (docs/10 §A2): jurnal, qabul qilish (FIFO / qo'lda), storno, kvitansiya. */
export function PaymentsTab({ period }: { period: Period }) {
  const { t } = useTranslation();
  const session = useSession();
  const access = useFinanceAccess();
  const q = useQuery(paymentsQuery(session, period));
  const [open, setOpen] = useState(false);
  const [reversing, setReversing] = useState<Payment | null>(null);

  const columns = useMemo<ColumnDef<Payment>[]>(
    () => [
      {
        id: 'date',
        accessorFn: (p) => p.createdAt,
        header: t('finance.pay.date'),
        meta: { label: t('finance.pay.date') },
        cell: ({ row }) => (
          <span className="text-xs text-2 tabular-nums">{fmtDateTime(row.original.createdAt)}</span>
        ),
      },
      {
        id: 'shop',
        accessorFn: (p) => p.shopName,
        header: t('finance.pay.shop'),
        meta: { label: t('finance.pay.shop') },
        cell: ({ row }) => (
          <span className="block max-w-56 truncate font-semibold">{row.original.shopName}</span>
        ),
      },
      {
        id: 'method',
        accessorFn: (p) => p.method,
        header: t('finance.pay.method'),
        meta: { label: t('finance.pay.method') },
        cell: ({ row }) => <MethodText p={row.original} />,
      },
      {
        id: 'orders',
        accessorFn: (p) => p.orders.join(', '),
        header: t('finance.pay.orders'),
        meta: { label: t('finance.pay.orders') },
        cell: ({ row }) => (
          <span className="block max-w-48 truncate font-mono text-xs">
            {row.original.orders.join(', ') || t('finance.pay.advance')}
          </span>
        ),
      },
      {
        id: 'by',
        accessorFn: (p) => p.createdByName ?? '',
        header: t('finance.pay.by'),
        meta: { label: t('finance.pay.by') },
      },
      {
        id: 'amount',
        accessorFn: (p) => p.amount,
        header: t('finance.pay.amount'),
        meta: { label: t('finance.pay.amount'), align: 'right' },
        cell: ({ row }) => <AmountText p={row.original} />,
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <RowActions p={row.original} canReverse={access.reverse} onReverse={setReversing} />
        ),
      },
    ],
    [t, access.reverse],
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {q.data ? (
          <p className="text-sm text-2">
            {t('finance.pay.total')}{' '}
            <Money value={q.data.total} className="font-bold text-1" suffix />
          </p>
        ) : (
          <span />
        )}
        {access.receive ? (
          <Button
            iconLeft={<Plus aria-hidden />}
            onClick={() => {
              setOpen(true);
            }}
          >
            {t('finance.pay.receive')}
          </Button>
        ) : null}
      </div>
      <QueryState
        pending={q.isPending}
        error={q.isError ? q.error : null}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      >
        {() => (
          <DataTable
            data={q.data?.items ?? []}
            columns={columns}
            getRowId={(p) => String(p.id)}
            searchPlaceholder={t('finance.pay.search')}
            emptyIcon={<HandCoins aria-hidden />}
            emptyTitle={t('finance.pay.emptyTitle')}
            emptyDescription={t('finance.pay.emptyText')}
            renderCard={(p) => (
              <div className="flex flex-col gap-1">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 truncate font-semibold">{p.shopName}</span>
                  <AmountText p={p} />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-2">
                  <span>{fmtDateTime(p.createdAt)}</span>
                  <MethodText p={p} />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-xs text-3">
                    {p.orders.join(', ') || t('finance.pay.advance')}
                  </span>
                  <RowActions p={p} canReverse={access.reverse} onReverse={setReversing} />
                </div>
              </div>
            )}
          />
        )}
      </QueryState>
      <Sheet open={open} onOpenChange={setOpen} title={t('finance.pay.receiveTitle')}>
        {open ? (
          <ReceiveForm
            onDone={() => {
              setOpen(false);
            }}
          />
        ) : null}
      </Sheet>
      <ReverseDialog
        key={reversing?.id ?? 0}
        payment={reversing}
        onClose={() => {
          setReversing(null);
        }}
      />
    </div>
  );
}

function AmountText({ p }: { p: Payment }) {
  return (
    <span
      className={cn(
        'shrink-0 font-semibold tabular-nums',
        p.reversed ? 'text-3 line-through' : 'text-success',
      )}
    >
      {formatMoney(p.amount)}
    </span>
  );
}

function MethodText({ p }: { p: Payment }) {
  const { t } = useTranslation();
  return (
    <span className="text-xs text-2">
      {p.viaCourier ? t('finance.pay.viaCourier') : t(`finance.method.${p.method}`)}
      {p.reversed ? (
        <span className="ml-1.5 rounded-sm bg-danger-soft px-1.5 py-0.5 font-semibold text-danger">
          {t('finance.pay.reversed')}
        </span>
      ) : null}
    </span>
  );
}

function RowActions({
  p,
  canReverse,
  onReverse,
}: {
  p: Payment;
  canReverse: boolean;
  onReverse: (p: Payment) => void;
}) {
  const { t } = useTranslation();
  const session = useSession();
  return (
    <div className="flex justify-end gap-1">
      <IconButton
        label={t('finance.pay.receipt')}
        icon={<FileText />}
        variant="ghost"
        onClick={(e) => {
          e.stopPropagation();
          openPdf(session, `/admin/payments/${String(p.id)}/receipt.pdf`).catch((err: unknown) => {
            toast.error(errorMessage(t, err));
          });
        }}
      />
      {canReverse && !p.viaCourier && !p.reversed ? (
        <IconButton
          label={t('finance.pay.reverse')}
          icon={<Undo2 />}
          variant="ghost"
          className="text-danger"
          onClick={(e) => {
            e.stopPropagation();
            onReverse(p);
          }}
        />
      ) : null}
    </div>
  );
}

function ReverseDialog({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <ConfirmDialog
      open={payment !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      tone="danger"
      title={t('finance.pay.reverseTitle')}
      description={
        payment
          ? t('finance.pay.reverseText', {
              shop: payment.shopName,
              sum: formatMoney(payment.amount),
            })
          : undefined
      }
      confirmLabel={t('finance.pay.reverse')}
      onConfirm={async () => {
        if (!payment) return;
        if (reason.trim().length < 3) {
          setError(t('finance.reasonRequired'));
          throw new Error('reason');
        }
        try {
          await reversePayment(session, payment.id, reason.trim());
          toast.success(t('finance.pay.reversedToast'));
          void qc.invalidateQueries({ queryKey: FINANCE_KEY });
          onClose();
        } catch (e) {
          setError(errorMessage(t, e));
          throw e;
        }
      }}
    >
      <Textarea
        label={t('finance.reason')}
        value={reason}
        maxLength={255}
        rows={2}
        error={error ?? undefined}
        onChange={(e) => {
          setReason(e.target.value);
        }}
      />
    </ConfirmDialog>
  );
}

/** To'lov qabul qilish: magazin → qarz va ochiq buyurtmalar → summa, usul, kassa, taqsimlash. */
export function ReceiveForm({
  onDone,
  shopId: fixedShop,
}: {
  onDone: () => void;
  shopId?: string;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const shops = useQuery({ ...shopOptionsQuery(session), enabled: fixedShop === undefined });
  const accounts = useQuery(accountsQuery(session));
  const [shopId, setShopId] = useState<string | null>(fixedShop ?? null);
  const debt = useQuery(shopDebtQuery(session, shopId));
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<ReceiveMethod>('CASH');
  const [accountPick, setAccountId] = useState<string>('');
  const [mode, setMode] = useState<'FIFO' | 'MANUAL'>('FIFO');
  const [manual, setManual] = useState<Record<string, number | null>>({});
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const activeAccounts = useMemo(
    () => (accounts.data ?? []).filter((a) => a.isActive),
    [accounts.data],
  );
  // Usulga mos kassa: naqd → naqd kassa, o'tkazma/onlayn → bank.
  // Usul almashganda tanlov tozalanadi (onValueChange ichida).
  const want = method === 'CASH' ? 'CASH' : method === 'TRANSFER' ? 'BANK' : 'ONLINE';
  const autoAccount = activeAccounts.find((a) => a.type === want) ?? activeAccounts[0];
  const accountId = accountPick || (autoAccount ? String(autoAccount.id) : '');

  const open = useMemo(() => debt.data?.openOrders ?? [], [debt.data]);
  const fifo = useMemo(
    () =>
      allocateFifo(
        open.map((o) => ({ orderId: o.id, due: o.due })),
        amount ?? 0,
      ),
    [open, amount],
  );
  const manualSum = Object.values(manual).reduce<number>((a, v) => a + (v ?? 0), 0);

  const m = useMutation({
    mutationFn: () => {
      const body: PaymentInput = {
        shopId: shopId ?? '',
        amount: amount ?? 0,
        method,
        accountId: Number(accountId),
        ...(note.trim() ? { note: note.trim() } : {}),
        allocation:
          mode === 'FIFO'
            ? { mode: 'FIFO' }
            : {
                mode: 'MANUAL',
                items: Object.entries(manual)
                  .filter((e): e is [string, number] => (e[1] ?? 0) > 0)
                  .map(([orderId, v]) => ({ orderId, amount: v })),
              },
      };
      return receivePayment(session, body);
    },
    onSuccess: (r) => {
      toast.success(
        r.debt > 0
          ? t('finance.pay.okDebt', { sum: formatMoney(r.debt) })
          : t('finance.pay.okClear'),
      );
      void qc.invalidateQueries({ queryKey: FINANCE_KEY });
      onDone();
    },
    onError: (e) => {
      setError(errorMessage(t, e));
    },
  });

  const canSubmit =
    shopId !== null &&
    (amount ?? 0) > 0 &&
    accountId !== '' &&
    (mode === 'FIFO' || manualSum <= (amount ?? 0));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        if (canSubmit) m.mutate();
      }}
    >
      {fixedShop === undefined ? (
        shops.isPending ? (
          <Skeleton className="h-12 w-full" />
        ) : (
          <Combobox
            label={t('finance.pay.shop')}
            required
            value={shopId}
            onValueChange={(v) => {
              setShopId(v);
              setManual({});
            }}
            placeholder={t('finance.pay.pickShop')}
            searchPlaceholder={t('finance.pay.searchShop')}
            emptyText={t('finance.pay.noShops')}
            options={(shops.data?.items ?? []).map((s) => ({
              value: s.id,
              label: s.name,
              description: s.ownerFullName,
            }))}
          />
        )
      ) : null}
      {shopId !== null ? (
        debt.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : debt.data ? (
          <Card padding="md" className="flex flex-col gap-1 bg-surface-2">
            <div className="flex justify-between text-sm">
              <span className="text-2">{t('finance.pay.currentDebt')}</span>
              <Money value={debt.data.debt} className="font-bold text-danger" suffix />
            </div>
            {debt.data.advance > 0 ? (
              <div className="flex justify-between text-sm">
                <span className="text-2">{t('finance.pay.currentAdvance')}</span>
                <Money value={debt.data.advance} className="font-semibold text-success" suffix />
              </div>
            ) : null}
            <div className="flex justify-between text-xs text-3">
              <span>{t('finance.pay.openOrders', { count: open.length })}</span>
              <span>
                {t('finance.limit')}: {formatMoney(debt.data.creditLimit)}
              </span>
            </div>
          </Card>
        ) : null
      ) : null}
      <MoneyInput
        label={t('finance.pay.amount')}
        required
        value={amount}
        onValueChange={setAmount}
      />
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('finance.pay.method')}>
        {RECEIVE_METHODS.map((x) => (
          <Chip
            key={x}
            role="radio"
            aria-checked={method === x}
            selected={method === x}
            onSelectedChange={() => {
              setMethod(x);
              setAccountId('');
            }}
          >
            {t(`finance.method.${x}`)}
          </Chip>
        ))}
      </div>
      <Select
        label={t('finance.pay.account')}
        value={accountId}
        onValueChange={setAccountId}
        options={activeAccounts.map((a) => ({ value: String(a.id), label: a.name }))}
      />
      {open.length > 0 ? (
        <div className="flex flex-col gap-2">
          <div className="flex gap-2" role="radiogroup" aria-label={t('finance.pay.allocation')}>
            {(['FIFO', 'MANUAL'] as const).map((x) => (
              <Chip
                key={x}
                role="radio"
                aria-checked={mode === x}
                selected={mode === x}
                onSelectedChange={() => {
                  setMode(x);
                }}
              >
                {t(`finance.pay.mode.${x}`)}
              </Chip>
            ))}
          </div>
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
            {open.map((o) => {
              const applied = fifo.allocations.find((a) => a.orderId === o.id)?.amount ?? 0;
              return (
                <li key={o.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-semibold">№ {o.number}</p>
                    <p className="text-xs text-3">
                      {o.deliveredAt ? fmtDate(o.deliveredAt) : ''} ·{' '}
                      {t('finance.pay.due', { sum: formatMoney(o.due) })}
                    </p>
                  </div>
                  {mode === 'FIFO' ? (
                    <span
                      className={cn(
                        'text-sm font-semibold tabular-nums',
                        applied > 0 ? 'text-success' : 'text-3',
                      )}
                    >
                      {applied > 0 ? formatMoney(applied) : '—'}
                    </span>
                  ) : (
                    <MoneyInput
                      aria-label={`№ ${o.number}`}
                      className="w-36"
                      value={manual[o.id] ?? null}
                      onValueChange={(v) => {
                        setManual((cur) => ({
                          ...cur,
                          [o.id]: v === null ? null : Math.min(v, o.due),
                        }));
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          {mode === 'FIFO' && fifo.unallocated > 0 ? (
            <p className="text-sm text-success">
              {t('finance.pay.willAdvance', { sum: formatMoney(fifo.unallocated) })}
            </p>
          ) : null}
          {mode === 'MANUAL' && manualSum > (amount ?? 0) ? (
            <p className="text-sm text-danger">{t('finance.pay.manualOver')}</p>
          ) : null}
        </div>
      ) : null}
      <Textarea
        label={t('finance.note')}
        value={note}
        maxLength={255}
        rows={2}
        onChange={(e) => {
          setNote(e.target.value);
        }}
      />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" fullWidth size="lg" loading={m.isPending} disabled={!canSubmit}>
        {t('finance.pay.submit')}
      </Button>
    </form>
  );
}
