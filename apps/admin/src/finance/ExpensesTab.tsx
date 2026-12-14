import { AuthImage, errorMessage, useSession } from '@barff/core';
import { formatMoney, type Expense, type ExpenseIcon } from '@barff/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Dialog,
  IconButton,
  Input,
  Money,
  MoneyInput,
  PhotoCapture,
  Select,
  Textarea,
  cn,
  toast,
  type ColumnDef,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Circle,
  Fuel,
  ImageIcon,
  Megaphone,
  Package,
  Plus,
  Receipt,
  Wallet,
  Wrench,
  XCircle,
  Zap,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { tashkentDay } from '../dispatch/api';
import {
  FINANCE_KEY,
  accountsQuery,
  cancelExpense,
  categoriesQuery,
  createExpense,
  expensesQuery,
  uploadReceipt,
  type Period,
} from './api';
import { QueryState } from './common';
import { fmtDate, useFinanceAccess } from './format';

const EXPENSE_ICON: Record<ExpenseIcon, ReactNode> = {
  fuel: <Fuel aria-hidden />,
  wallet: <Wallet aria-hidden />,
  wrench: <Wrench aria-hidden />,
  package: <Package aria-hidden />,
  building: <Building2 aria-hidden />,
  zap: <Zap aria-hidden />,
  megaphone: <Megaphone aria-hidden />,
  circle: <Circle aria-hidden />,
};

/** Xarajatlar (docs/10 §A5): kategoriya bo'yicha (oldingi davr bilan), ro'yxat, chek rasmi. */
export function ExpensesTab({ period }: { period: Period }) {
  const { t } = useTranslation();
  const session = useSession();
  const access = useFinanceAccess();
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const q = useQuery(expensesQuery(session, period, categoryId));
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState<Expense | null>(null);
  const [photo, setPhoto] = useState<Expense | null>(null);

  const columns = useMemo<ColumnDef<Expense>[]>(
    () => [
      {
        id: 'date',
        accessorFn: (e) => e.spentAt,
        header: t('finance.pay.date'),
        meta: { label: t('finance.pay.date') },
        cell: ({ row }) => <span className="tabular-nums">{fmtDate(row.original.spentAt)}</span>,
      },
      {
        id: 'category',
        accessorFn: (e) => e.categoryName,
        header: t('finance.exp.category'),
        meta: { label: t('finance.exp.category') },
        cell: ({ row }) => <CategoryCell e={row.original} />,
      },
      {
        id: 'note',
        accessorFn: (e) => e.note ?? '',
        header: t('finance.note'),
        meta: { label: t('finance.note') },
        cell: ({ row }) => (
          <span className="block max-w-64 truncate text-sm text-2">{row.original.note ?? '—'}</span>
        ),
      },
      {
        id: 'account',
        accessorFn: (e) => e.accountName,
        header: t('finance.pay.account'),
        meta: { label: t('finance.pay.account') },
      },
      {
        id: 'amount',
        accessorFn: (e) => e.amount,
        header: t('finance.pay.amount'),
        meta: { label: t('finance.pay.amount'), align: 'right' },
        cell: ({ row }) => <AmountCell e={row.original} />,
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <Actions
            e={row.original}
            canCancel={access.expense}
            onPhoto={setPhoto}
            onCancel={setCancelling}
          />
        ),
      },
    ],
    [t, access.expense],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {q.data ? (
          <p className="text-sm text-2">
            {t('finance.exp.total')}{' '}
            <Money value={q.data.total} className="font-bold text-1" suffix />
          </p>
        ) : (
          <span />
        )}
        {access.expense ? (
          <Button
            iconLeft={<Plus aria-hidden />}
            onClick={() => {
              setAdding(true);
            }}
          >
            {t('finance.exp.add')}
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
          <>
            {q.data && q.data.byCategory.length > 0 ? (
              <ByCategory
                rows={q.data.byCategory}
                selected={categoryId}
                onSelect={(id) => {
                  setCategoryId((cur) => (cur === id ? null : id));
                }}
              />
            ) : null}
            <DataTable
              data={q.data?.items ?? []}
              columns={columns}
              getRowId={(e) => String(e.id)}
              emptyIcon={<Receipt aria-hidden />}
              emptyTitle={t('finance.exp.emptyTitle')}
              emptyDescription={t('finance.exp.emptyText')}
              renderCard={(e) => (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <CategoryCell e={e} />
                    <AmountCell e={e} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs text-3">
                      {fmtDate(e.spentAt)} · {e.accountName}
                      {e.note ? ` · ${e.note}` : ''}
                    </span>
                    <Actions
                      e={e}
                      canCancel={access.expense}
                      onPhoto={setPhoto}
                      onCancel={setCancelling}
                    />
                  </div>
                </div>
              )}
            />
          </>
        )}
      </QueryState>
      {adding ? (
        <ExpenseDialog
          onClose={() => {
            setAdding(false);
          }}
        />
      ) : null}
      <CancelDialog
        key={cancelling?.id ?? 0}
        expense={cancelling}
        onClose={() => {
          setCancelling(null);
        }}
      />
      <Dialog
        open={photo !== null}
        onOpenChange={(o) => {
          if (!o) setPhoto(null);
        }}
        title={t('finance.exp.receipt')}
        description={photo ? `${photo.categoryName} · ${formatMoney(photo.amount)}` : undefined}
        size="lg"
      >
        {photo?.receiptUrl ? (
          <AuthImage
            url={photo.receiptUrl}
            alt={t('finance.exp.receipt')}
            className="max-h-[70dvh] w-full rounded-md object-contain"
          />
        ) : null}
      </Dialog>
    </div>
  );
}

function CategoryCell({ e }: { e: Expense }) {
  return (
    <span className={cn('flex min-w-0 items-center gap-2', e.cancelled && 'opacity-60')}>
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface-2 text-2 [&_svg]:size-4">
        {EXPENSE_ICON[e.icon]}
      </span>
      <span className="truncate font-semibold">{e.categoryName}</span>
    </span>
  );
}

function AmountCell({ e }: { e: Expense }) {
  const { t } = useTranslation();
  return (
    <span className="flex shrink-0 flex-col items-end">
      <span
        className={cn(
          'font-semibold tabular-nums',
          e.cancelled ? 'text-3 line-through' : 'text-danger',
        )}
      >
        −{formatMoney(e.amount)}
      </span>
      {e.cancelled ? (
        <span className="text-[11px] font-semibold text-3">{t('finance.exp.cancelled')}</span>
      ) : null}
    </span>
  );
}

function Actions({
  e,
  canCancel,
  onPhoto,
  onCancel,
}: {
  e: Expense;
  canCancel: boolean;
  onPhoto: (e: Expense) => void;
  onCancel: (e: Expense) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex justify-end gap-1">
      {e.receiptUrl ? (
        <IconButton
          label={t('finance.exp.receipt')}
          icon={<ImageIcon />}
          variant="ghost"
          onClick={(ev) => {
            ev.stopPropagation();
            onPhoto(e);
          }}
        />
      ) : null}
      {canCancel && !e.cancelled ? (
        <IconButton
          label={t('finance.exp.cancel')}
          icon={<XCircle />}
          variant="ghost"
          className="text-danger"
          onClick={(ev) => {
            ev.stopPropagation();
            onCancel(e);
          }}
        />
      ) : null}
    </div>
  );
}

function ByCategory({
  rows,
  selected,
  onSelect,
}: {
  rows: {
    categoryId: number;
    name: string;
    icon: ExpenseIcon;
    amount: number;
    prevAmount: number;
  }[];
  selected: number | null;
  onSelect: (id: number) => void;
}) {
  const { t } = useTranslation();
  const max = Math.max(1, ...rows.map((r) => Math.max(r.amount, r.prevAmount)));
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <h2 className="font-heading text-base font-bold">{t('finance.exp.byCategory')}</h2>
      <ul className="flex flex-col gap-1">
        {rows.map((r) => {
          const change =
            r.prevAmount > 0 ? Math.round(((r.amount - r.prevAmount) / r.prevAmount) * 100) : null;
          return (
            <li key={r.categoryId}>
              <button
                type="button"
                aria-pressed={selected === r.categoryId}
                onClick={() => {
                  onSelect(r.categoryId);
                }}
                className={cn(
                  'flex min-h-11 w-full flex-col gap-1 rounded-md px-2 py-1.5 text-left transition-colors',
                  'focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none',
                  selected === r.categoryId ? 'bg-primary-soft' : 'hover:bg-surface-2',
                )}
              >
                <span className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2 [&_svg]:size-4 [&_svg]:text-3">
                    {EXPENSE_ICON[r.icon]}
                    {r.name}
                  </span>
                  <span className="flex items-baseline gap-2">
                    <Money value={r.amount} className="font-semibold" />
                    {change !== null ? (
                      <span
                        className={cn(
                          'w-12 text-right text-xs font-semibold tabular-nums',
                          change > 0 ? 'text-danger' : 'text-success',
                        )}
                        title={t('finance.exp.prev', { sum: formatMoney(r.prevAmount) })}
                      >
                        {change > 0 ? '+' : ''}
                        {change}%
                      </span>
                    ) : (
                      <span className="w-12" />
                    )}
                  </span>
                </span>
                <span className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <span
                    className="block h-full rounded-full bg-danger"
                    style={{ width: `${String(Math.round((r.amount / max) * 100))}%` }}
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function ExpenseDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const cats = useQuery(categoriesQuery(session));
  const accounts = useQuery(accountsQuery(session));
  const [categoryPick, setCategoryId] = useState('');
  const [accountPick, setAccountId] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState(() => tashkentDay());
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<Blob | null>(null);
  const defaultCategory = cats.data?.find((x) => x.isActive);
  const defaultAccount = accounts.data?.find((x) => x.isActive && x.type === 'CASH');
  const categoryId = categoryPick || (defaultCategory ? String(defaultCategory.id) : '');
  const accountId = accountPick || (defaultAccount ? String(defaultAccount.id) : '');
  const m = useMutation({
    mutationFn: async () => {
      const receiptKey = photo ? (await uploadReceipt(session, photo)).key : undefined;
      await createExpense(session, {
        categoryId: Number(categoryId),
        accountId: Number(accountId),
        amount: amount ?? 0,
        spentAt: date,
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(receiptKey ? { receiptKey } : {}),
      });
    },
    onSuccess: () => {
      toast.success(t('finance.exp.added'));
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
      title={t('finance.exp.add')}
      footer={
        <Button
          loading={m.isPending}
          disabled={(amount ?? 0) <= 0 || categoryId === '' || accountId === ''}
          onClick={() => {
            m.mutate();
          }}
        >
          {t('finance.save')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Select
          label={t('finance.exp.category')}
          value={categoryId}
          onValueChange={setCategoryId}
          options={(cats.data ?? [])
            .filter((c) => c.isActive)
            .map((c) => ({ value: String(c.id), label: c.name }))}
        />
        <div className="grid grid-cols-2 gap-3">
          <MoneyInput label={t('finance.pay.amount')} value={amount} onValueChange={setAmount} />
          <Input
            type="date"
            label={t('finance.pay.date')}
            value={date}
            max={tashkentDay()}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
          />
        </div>
        <Select
          label={t('finance.pay.account')}
          value={accountId}
          onValueChange={setAccountId}
          options={(accounts.data ?? [])
            .filter((a) => a.isActive)
            .map((a) => ({ value: String(a.id), label: `${a.name} · ${formatMoney(a.balance)}` }))}
        />
        <Textarea
          label={t('finance.note')}
          rows={2}
          maxLength={255}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
          }}
        />
        <PhotoCapture
          value={photo}
          onChange={setPhoto}
          label={t('finance.exp.receiptPhoto')}
          compress={{ maxSize: 1600, maxBytes: 1_800_000 }}
        />
      </div>
    </Dialog>
  );
}

function CancelDialog({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <ConfirmDialog
      open={expense !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      tone="danger"
      title={t('finance.exp.cancelTitle')}
      description={expense ? `${expense.categoryName} · ${formatMoney(expense.amount)}` : undefined}
      confirmLabel={t('finance.exp.cancel')}
      onConfirm={async () => {
        if (!expense) return;
        if (reason.trim().length < 3) {
          setError(t('finance.reasonRequired'));
          throw new Error('reason');
        }
        try {
          await cancelExpense(session, expense.id, reason.trim());
          toast.success(t('finance.exp.cancelledToast'));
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
        rows={2}
        maxLength={255}
        value={reason}
        error={error ?? undefined}
        onChange={(e) => {
          setReason(e.target.value);
        }}
      />
    </ConfirmDialog>
  );
}
