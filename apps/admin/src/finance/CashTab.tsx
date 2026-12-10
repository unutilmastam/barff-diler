import { errorMessage, openPdf, useSession } from '@barff/core';
import {
  CASH_ACCOUNT_TYPES,
  formatMoney,
  type CashAccount,
  type CashAccountType,
  type CashClosing,
  type CashMovement,
  type CourierCashTrip,
} from '@barff/shared';
import {
  Button,
  Card,
  DataTable,
  Dialog,
  IconButton,
  Input,
  Money,
  MoneyInput,
  Select,
  Skeleton,
  Textarea,
  cn,
  toast,
  type ColumnDef,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Banknote,
  CalendarCheck,
  FileText,
  Landmark,
  Plus,
  Smartphone,
  Truck,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { tashkentDay } from '../dispatch/api';
import {
  FINANCE_KEY,
  accountsQuery,
  closeDay,
  closingPreviewQuery,
  closingsQuery,
  courierCashQuery,
  createAccount,
  handoverTrip,
  movementsQuery,
  transferCash,
  type Period,
} from './api';
import { QueryState } from './common';
import { fmtDate, fmtDateTime, useFinanceAccess } from './format';

const TYPE_ICON: Record<CashAccountType, ReactNode> = {
  CASH: <Banknote aria-hidden />,
  BANK: <Landmark aria-hidden />,
  ONLINE: <Smartphone aria-hidden />,
};

type DialogKind = 'transfer' | 'close' | 'account' | null;

/** Kassa (docs/10 §A4): qoldiqlar, kuryerdan naqd, o'tkazma, kun yopish (Z-hisobot), harakatlar. */
export function CashTab({ period }: { period: Period }) {
  const { t } = useTranslation();
  const session = useSession();
  const access = useFinanceAccess();
  const accounts = useQuery(accountsQuery(session));
  const [accountId, setAccountId] = useState<number | null>(null);
  const [dialog, setDialog] = useState<DialogKind>(null);

  return (
    <div className="flex flex-col gap-4">
      <QueryState
        pending={accounts.isPending}
        error={accounts.isError ? accounts.error : null}
        onRetry={() => void accounts.refetch()}
        retrying={accounts.isFetching}
        skeleton={<Skeleton className="h-24 w-full" />}
      >
        {() => (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {(accounts.data ?? []).map((a) => (
              <AccountCard
                key={a.id}
                a={a}
                selected={accountId === a.id}
                onSelect={() => {
                  setAccountId((cur) => (cur === a.id ? null : a.id));
                }}
              />
            ))}
          </div>
        )}
      </QueryState>
      {access.cash ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            iconLeft={<ArrowLeftRight aria-hidden />}
            onClick={() => {
              setDialog('transfer');
            }}
          >
            {t('finance.cash.transfer')}
          </Button>
          <Button
            variant="secondary"
            iconLeft={<CalendarCheck aria-hidden />}
            onClick={() => {
              setDialog('close');
            }}
          >
            {t('finance.cash.closeDay')}
          </Button>
          <Button
            variant="ghost"
            iconLeft={<Plus aria-hidden />}
            onClick={() => {
              setDialog('account');
            }}
          >
            {t('finance.cash.newAccount')}
          </Button>
        </div>
      ) : null}
      <CourierCash />
      <Movements period={period} accountId={accountId} />
      <Closings accountId={accountId} />
      {dialog === 'transfer' ? (
        <TransferDialog
          accounts={accounts.data ?? []}
          onClose={() => {
            setDialog(null);
          }}
        />
      ) : dialog === 'close' ? (
        <CloseDayDialog
          accounts={accounts.data ?? []}
          initial={accountId}
          onClose={() => {
            setDialog(null);
          }}
        />
      ) : dialog === 'account' ? (
        <AccountDialog
          onClose={() => {
            setDialog(null);
          }}
        />
      ) : null}
    </div>
  );
}

function AccountCard({
  a,
  selected,
  onSelect,
}: {
  a: CashAccount;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'flex min-h-11 items-center gap-3 rounded-lg border bg-surface p-4 text-left transition-colors',
        'focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none',
        selected ? 'border-primary' : 'border-border hover:border-border-strong',
        !a.isActive && 'opacity-60',
      )}
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-md bg-primary-soft text-primary [&_svg]:size-5.5">
        {TYPE_ICON[a.type]}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] text-3">
          {a.name}
          {a.isActive ? '' : ` · ${t('finance.cash.inactive')}`}
        </span>
        <Money value={a.balance} className="font-display text-xl font-bold" suffix />
      </span>
    </button>
  );
}

function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 font-heading text-base font-bold [&_svg]:size-4.5 [&_svg]:text-3">
      {icon}
      {children}
    </h2>
  );
}

function CourierCash() {
  const { t } = useTranslation();
  const session = useSession();
  const access = useFinanceAccess();
  const q = useQuery(courierCashQuery(session));
  const [trip, setTrip] = useState<CourierCashTrip | null>(null);
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <SectionTitle icon={<Truck />}>{t('finance.cash.courierTitle')}</SectionTitle>
      <QueryState
        pending={q.isPending}
        error={q.isError ? q.error : null}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
        skeleton={<Skeleton className="h-16 w-full" />}
      >
        {() =>
          (q.data ?? []).length === 0 ? (
            <p className="text-sm text-3">{t('finance.cash.courierNone')}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {(q.data ?? []).map((x) => (
                <li key={x.tripId} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{x.courierName}</p>
                    <p className="text-xs text-3">
                      {fmtDate(x.date)} · {t('finance.cash.orders', { count: x.orders })}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Money value={x.expected} className="font-bold" />
                    {access.receive ? (
                      <Button
                        size="sm"
                        onClick={() => {
                          setTrip(x);
                        }}
                      >
                        {t('finance.cash.accept')}
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
      {trip ? (
        <HandoverDialog
          trip={trip}
          onClose={() => {
            setTrip(null);
          }}
        />
      ) : null}
    </Card>
  );
}

function HandoverDialog({ trip, onClose }: { trip: CourierCashTrip; onClose: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [counted, setCounted] = useState<number | null>(trip.expected);
  const [note, setNote] = useState('');
  const diff = (counted ?? 0) - trip.expected;
  const m = useMutation({
    mutationFn: () =>
      handoverTrip(session, trip.tripId, {
        counted: counted ?? 0,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: () => {
      toast.success(t('finance.cash.accepted'));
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
      title={t('finance.cash.acceptTitle')}
      description={`${trip.courierName} · ${fmtDate(trip.date)}`}
      footer={
        <Button
          loading={m.isPending}
          disabled={counted === null || (diff !== 0 && note.trim() === '')}
          onClick={() => {
            m.mutate();
          }}
        >
          {t('finance.cash.accept')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="flex justify-between text-sm">
          <span className="text-2">{t('finance.cash.expected')}</span>
          <Money value={trip.expected} className="font-bold" suffix />
        </p>
        <MoneyInput label={t('finance.cash.counted')} value={counted} onValueChange={setCounted} />
        {diff !== 0 ? (
          <>
            <p className={cn('text-sm font-semibold', diff < 0 ? 'text-danger' : 'text-warning')}>
              {t('finance.cash.diff', { sum: formatMoney(diff) })}
            </p>
            <Textarea
              label={t('finance.reason')}
              required
              rows={2}
              maxLength={255}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
              }}
            />
          </>
        ) : null}
      </div>
    </Dialog>
  );
}

const MOVE_TONE: Record<string, string> = {
  IN_PAYMENT: 'text-success',
  IN_COURIER: 'text-success',
  TRANSFER_IN: 'text-info',
  TRANSFER_OUT: 'text-info',
  OUT_EXPENSE: 'text-danger',
  REVERSAL: 'text-warning',
  ADJUST: 'text-2',
};

function Movements({ period, accountId }: { period: Period; accountId: number | null }) {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery(movementsQuery(session, period, accountId));
  const columns = useMemo<ColumnDef<CashMovement>[]>(
    () => [
      {
        id: 'date',
        accessorFn: (m) => m.createdAt,
        header: t('finance.pay.date'),
        meta: { label: t('finance.pay.date') },
        cell: ({ row }) => (
          <span className="text-xs text-2 tabular-nums">{fmtDateTime(row.original.createdAt)}</span>
        ),
      },
      {
        id: 'type',
        accessorFn: (m) => m.type,
        header: t('finance.cash.type'),
        meta: { label: t('finance.cash.type') },
        cell: ({ row }) => t(`finance.move.${row.original.type}`),
      },
      {
        id: 'account',
        accessorFn: (m) => m.accountName,
        header: t('finance.pay.account'),
        meta: { label: t('finance.pay.account') },
      },
      {
        id: 'ref',
        accessorFn: (m) => `${m.ref ?? ''} ${m.note ?? ''}`,
        header: t('finance.cash.ref'),
        meta: { label: t('finance.cash.ref') },
        cell: ({ row }) => (
          <span className="block max-w-64 truncate text-sm">
            {row.original.ref ?? row.original.note ?? '—'}
          </span>
        ),
      },
      {
        id: 'amount',
        accessorFn: (m) => m.amount,
        header: t('finance.pay.amount'),
        meta: { label: t('finance.pay.amount'), align: 'right' },
        cell: ({ row }) => <MoveAmount m={row.original} />,
      },
    ],
    [t],
  );
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle icon={<ArrowLeftRight />}>{t('finance.cash.movements')}</SectionTitle>
      <DataTable
        data={q.data?.items ?? []}
        columns={columns}
        getRowId={(m) => String(m.id)}
        loading={q.isPending}
        error={q.isError}
        onRetry={() => void q.refetch()}
        emptyIcon={<Banknote aria-hidden />}
        emptyTitle={t('finance.cash.emptyTitle')}
        emptyDescription={t('finance.cash.emptyText')}
        renderCard={(m) => (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-semibold">
                {m.ref ?? m.note ?? t(`finance.move.${m.type}`)}
              </p>
              <p className="text-xs text-3">
                {t(`finance.move.${m.type}`)} · {m.accountName} · {fmtDateTime(m.createdAt)}
              </p>
            </div>
            <MoveAmount m={m} />
          </div>
        )}
      />
    </section>
  );
}

function MoveAmount({ m }: { m: CashMovement }) {
  return (
    <span className={cn('shrink-0 font-semibold tabular-nums', MOVE_TONE[m.type])}>
      {m.amount > 0 ? '+' : ''}
      {formatMoney(m.amount)}
    </span>
  );
}

function Closings({ accountId }: { accountId: number | null }) {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery(closingsQuery(session, accountId));
  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <SectionTitle icon={<CalendarCheck />}>{t('finance.cash.closings')}</SectionTitle>
      <QueryState
        pending={q.isPending}
        error={q.isError ? q.error : null}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
        skeleton={<Skeleton className="h-16 w-full" />}
      >
        {() =>
          (q.data ?? []).length === 0 ? (
            <p className="text-sm text-3">{t('finance.cash.closingsNone')}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {(q.data ?? []).map((c) => (
                <ClosingRow key={c.id} c={c} />
              ))}
            </ul>
          )
        }
      </QueryState>
    </Card>
  );
}

function ClosingRow({ c }: { c: CashClosing }) {
  const { t } = useTranslation();
  const session = useSession();
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="font-semibold">
          {fmtDate(c.date)} · {c.accountName}
        </p>
        <p className="truncate text-xs text-3">
          {t('finance.cash.closingLine', {
            inn: formatMoney(c.totalIn),
            out: formatMoney(c.totalOut),
            closing: formatMoney(c.closing),
          })}
          {c.diff !== 0 ? (
            <span className="ml-1 font-semibold text-danger">
              {t('finance.cash.diff', { sum: formatMoney(c.diff) })}
            </span>
          ) : null}
        </p>
      </div>
      <IconButton
        label={t('finance.cash.zReport')}
        icon={<FileText />}
        variant="ghost"
        onClick={() => {
          openPdf(session, `/admin/cash-closings/${String(c.id)}/report.pdf`).catch(
            (e: unknown) => {
              toast.error(errorMessage(t, e));
            },
          );
        }}
      />
    </li>
  );
}

function TransferDialog({ accounts, onClose }: { accounts: CashAccount[]; onClose: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const active = accounts.filter((a) => a.isActive);
  const [from, setFrom] = useState(String(active[0]?.id ?? ''));
  const [to, setTo] = useState(String(active[1]?.id ?? ''));
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const m = useMutation({
    mutationFn: () =>
      transferCash(session, {
        fromId: Number(from),
        toId: Number(to),
        amount: amount ?? 0,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: () => {
      toast.success(t('finance.cash.transferred'));
      void qc.invalidateQueries({ queryKey: FINANCE_KEY });
      onClose();
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });
  const options = active.map((a) => ({
    value: String(a.id),
    label: `${a.name} · ${formatMoney(a.balance)}`,
  }));
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('finance.cash.transfer')}
      footer={
        <Button
          loading={m.isPending}
          disabled={from === to || (amount ?? 0) <= 0}
          onClick={() => {
            m.mutate();
          }}
        >
          {t('finance.cash.transfer')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Select
          label={t('finance.cash.from')}
          value={from}
          onValueChange={setFrom}
          options={options}
        />
        <Select label={t('finance.cash.to')} value={to} onValueChange={setTo} options={options} />
        <MoneyInput label={t('finance.pay.amount')} value={amount} onValueChange={setAmount} />
        <Input
          label={t('finance.note')}
          maxLength={255}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
          }}
        />
      </div>
    </Dialog>
  );
}

function CloseDayDialog({
  accounts,
  initial,
  onClose,
}: {
  accounts: CashAccount[];
  initial: number | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [accountId, setAccountId] = useState(String(initial ?? accounts[0]?.id ?? ''));
  const [date, setDate] = useState(() => tashkentDay());
  const preview = useQuery(closingPreviewQuery(session, Number(accountId), date));
  // null — kiritilmagan: kutilgan qoldiq taklif qilinadi.
  const [countedEdit, setCounted] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const counted = countedEdit ?? preview.data?.closing ?? null;
  const diff = preview.data ? (counted ?? 0) - preview.data.closing : 0;
  const m = useMutation({
    mutationFn: () =>
      closeDay(session, {
        accountId: Number(accountId),
        date,
        counted: counted ?? 0,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: (c) => {
      toast.success(t('finance.cash.closed'));
      void qc.invalidateQueries({ queryKey: FINANCE_KEY });
      openPdf(session, `/admin/cash-closings/${String(c.id)}/report.pdf`).catch(() => undefined);
      onClose();
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });
  const p = preview.data;
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('finance.cash.closeDay')}
      description={t('finance.cash.closeHint')}
      footer={
        <Button
          loading={m.isPending}
          disabled={!p || p.closed || counted === null || (diff !== 0 && note.trim() === '')}
          onClick={() => {
            m.mutate();
          }}
        >
          {t('finance.cash.closeDay')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Select
            label={t('finance.pay.account')}
            value={accountId}
            onValueChange={(v) => {
              setAccountId(v);
              setCounted(null);
            }}
            options={accounts.map((a) => ({ value: String(a.id), label: a.name }))}
          />
          <Input
            type="date"
            label={t('finance.cash.date')}
            value={date}
            max={tashkentDay()}
            onChange={(e) => {
              if (e.target.value) {
                setDate(e.target.value);
                setCounted(null);
              }
            }}
          />
        </div>
        {preview.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : p ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-md bg-surface-2 p-3 text-sm">
            <dt className="text-2">{t('finance.cash.opening')}</dt>
            <dd className="text-right tabular-nums">{formatMoney(p.opening)}</dd>
            <dt className="text-2">{t('finance.cash.in')}</dt>
            <dd className="text-right text-success tabular-nums">+{formatMoney(p.totalIn)}</dd>
            <dt className="text-2">{t('finance.cash.out')}</dt>
            <dd className="text-right text-danger tabular-nums">−{formatMoney(p.totalOut)}</dd>
            <dt className="font-semibold">{t('finance.cash.byBooks')}</dt>
            <dd className="text-right font-bold tabular-nums">{formatMoney(p.closing)}</dd>
          </dl>
        ) : null}
        {p?.closed ? (
          <p className="text-sm font-semibold text-warning">{t('finance.cash.alreadyClosed')}</p>
        ) : (
          <>
            <MoneyInput
              label={t('finance.cash.counted')}
              value={counted}
              onValueChange={setCounted}
            />
            {diff !== 0 ? (
              <>
                <p className="text-sm font-semibold text-danger">
                  {t('finance.cash.diff', { sum: formatMoney(diff) })}
                </p>
                <Textarea
                  label={t('finance.reason')}
                  required
                  rows={2}
                  maxLength={255}
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                  }}
                />
              </>
            ) : null}
          </>
        )}
      </div>
    </Dialog>
  );
}

function AccountDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [type, setType] = useState<CashAccountType>('CASH');
  const m = useMutation({
    mutationFn: () => createAccount(session, { name: name.trim(), type }),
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
      title={t('finance.cash.newAccount')}
      footer={
        <Button
          loading={m.isPending}
          disabled={name.trim().length < 2}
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
          label={t('finance.cash.accountName')}
          maxLength={80}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        <Select
          label={t('finance.cash.type')}
          value={type}
          onValueChange={(v) => {
            const next = CASH_ACCOUNT_TYPES.find((x) => x === v);
            if (next) setType(next);
          }}
          options={CASH_ACCOUNT_TYPES.map((x) => ({
            value: x,
            label: t(`finance.accountType.${x}`),
          }))}
        />
      </div>
    </Dialog>
  );
}
