import { errorMessage, openPdf, useSession } from '@barff/core';
import {
  CASH_ACCOUNT_TYPES,
  formatMoney,
  type CashAccount,
  type CashAccountType,
  type CashClosing,
  type CashMovement,
  type StaffDebt,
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
  SegmentedControl,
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
  Users,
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
  handoverStaff,
  handoverTrip,
  movementsQuery,
  payStaffDebt,
  staffCashQuery,
  staffDebtsQuery,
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
      <StaffCash />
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

type StaffTab = 'COURIER' | 'AGENT';

/** Topshirish oynasi uchun umumiy ma'lumot (kuryer reysi yoki agent naqdi). */
interface HandoverTarget {
  name: string;
  subtitle: string;
  expected: number;
  submit: (body: { counted: number; note?: string }) => Promise<unknown>;
}

/**
 * B64: "Xodimlar qo'lidagi naqd" — pastda Kuryer / Agent tugmasi. Har bir xodim: topshirilmagan
 * naqd va (kam bergan bo'lsa) xodim qarzi. Kam topshirilsa — farq avtomatik xodim qarziga.
 */
function StaffCash() {
  const { t } = useTranslation();
  const session = useSession();
  const access = useFinanceAccess();
  const [tab, setTab] = useState<StaffTab>('COURIER');
  const trips = useQuery(courierCashQuery(session));
  const agents = useQuery(staffCashQuery(session));
  const debts = useQuery(staffDebtsQuery(session));
  const [target, setTarget] = useState<HandoverTarget | null>(null);
  const [debt, setDebt] = useState<StaffDebt | null>(null);
  const cash = tab === 'COURIER' ? trips : agents;
  const tabDebts = (debts.data ?? []).filter((d) =>
    tab === 'COURIER' ? d.role === 'COURIER' : d.role !== 'COURIER',
  );
  const sum = (xs: readonly { expected: number }[] | undefined) =>
    (xs ?? []).reduce((a, x) => a + x.expected, 0);
  const total = { COURIER: sum(trips.data), AGENT: sum(agents.data) };

  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <SectionTitle icon={<Users />}>{t('finance.cash.staffTitle')}</SectionTitle>
      <QueryState
        pending={cash.isPending || debts.isPending}
        error={cash.isError ? cash.error : debts.isError ? debts.error : null}
        onRetry={() => {
          void cash.refetch();
          void debts.refetch();
        }}
        retrying={cash.isFetching || debts.isFetching}
        skeleton={<Skeleton className="h-16 w-full" />}
      >
        {() => (
          <div className="flex flex-col gap-3">
            {tab === 'COURIER' ? (
              (trips.data ?? []).length === 0 ? (
                <p className="text-sm text-3">{t('finance.cash.courierNone')}</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border">
                  {(trips.data ?? []).map((x) => (
                    <HolderRow
                      key={x.tripId}
                      name={x.courierName}
                      meta={`${fmtDate(x.date)} · ${t('finance.cash.orders', { count: x.orders })}`}
                      amount={x.expected}
                      canAccept={access.receive}
                      onAccept={() => {
                        setTarget({
                          name: x.courierName,
                          subtitle: `${x.courierName} · ${fmtDate(x.date)}`,
                          expected: x.expected,
                          submit: (body) => handoverTrip(session, x.tripId, body),
                        });
                      }}
                    />
                  ))}
                </ul>
              )
            ) : (agents.data ?? []).length === 0 ? (
              <p className="text-sm text-3">{t('finance.cash.agentNone')}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {(agents.data ?? []).map((x) => (
                  <HolderRow
                    key={x.userId}
                    name={x.name}
                    meta={`${t(`roles.${x.role as 'AGENT'}`)} · ${t('finance.cash.payments', { count: x.entries })} · ${fmtDate(x.since)}`}
                    amount={x.expected}
                    canAccept={access.receive}
                    onAccept={() => {
                      setTarget({
                        name: x.name,
                        subtitle: x.name,
                        expected: x.expected,
                        submit: (body) => handoverStaff(session, x.userId, body),
                      });
                    }}
                  />
                ))}
              </ul>
            )}

            {tabDebts.length > 0 ? (
              <div className="flex flex-col gap-1 rounded-md border border-danger/30 bg-danger-soft/40 p-3">
                <p className="text-sm font-semibold text-danger">{t('finance.cash.debtsTitle')}</p>
                <ul className="flex flex-col divide-y divide-border">
                  {tabDebts.map((d) => (
                    <li key={d.userId} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{d.name}</p>
                        <p className="line-clamp-2 text-xs text-3">{d.items.at(-1)?.note}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <Money value={d.outstanding} className="font-bold text-danger" />
                        {access.receive ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setDebt(d);
                            }}
                          >
                            {t('finance.cash.debtPay')}
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </QueryState>
      <SegmentedControl
        aria-label={t('finance.cash.staffTitle')}
        value={tab}
        onValueChange={(v) => {
          setTab(v === 'AGENT' ? 'AGENT' : 'COURIER');
        }}
        items={[
          {
            value: 'COURIER',
            label: `${t('finance.cash.tabCourier')} · ${formatMoney(total.COURIER)}`,
          },
          { value: 'AGENT', label: `${t('finance.cash.tabAgent')} · ${formatMoney(total.AGENT)}` },
        ]}
        className="w-full"
      />
      {target ? (
        <HandoverDialog
          target={target}
          onClose={() => {
            setTarget(null);
          }}
        />
      ) : null}
      {debt ? (
        <DebtPayDialog
          debt={debt}
          onClose={() => {
            setDebt(null);
          }}
        />
      ) : null}
    </Card>
  );
}

function HolderRow(p: {
  name: string;
  meta: string;
  amount: number;
  canAccept: boolean;
  onAccept: () => void;
}) {
  const { t } = useTranslation();
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate font-semibold">{p.name}</p>
        <p className="truncate text-xs text-3">{p.meta}</p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <Money value={p.amount} className="font-bold" />
        {p.canAccept ? (
          <Button size="sm" onClick={p.onAccept}>
            {t('finance.cash.accept')}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function HandoverDialog({ target, onClose }: { target: HandoverTarget; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [counted, setCounted] = useState<number | null>(target.expected);
  const [note, setNote] = useState('');
  const diff = (counted ?? 0) - target.expected;
  const m = useMutation({
    mutationFn: () =>
      target.submit({ counted: counted ?? 0, ...(note.trim() ? { note: note.trim() } : {}) }),
    onSuccess: () => {
      toast.success(
        diff < 0
          ? t('finance.cash.acceptedDebt', { sum: formatMoney(-diff) })
          : t('finance.cash.accepted'),
      );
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
      description={target.subtitle}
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
          <Money value={target.expected} className="font-bold" suffix />
        </p>
        <MoneyInput label={t('finance.cash.counted')} value={counted} onValueChange={setCounted} />
        {diff !== 0 ? (
          <>
            <p className={cn('text-sm font-semibold', diff < 0 ? 'text-danger' : 'text-warning')}>
              {diff < 0
                ? t('finance.cash.shortDebt', { sum: formatMoney(-diff), name: target.name })
                : t('finance.cash.diff', { sum: formatMoney(diff) })}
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

function DebtPayDialog({ debt, onClose }: { debt: StaffDebt; onClose: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [amount, setAmount] = useState<number | null>(debt.outstanding);
  const [note, setNote] = useState('');
  const ok = amount !== null && amount > 0 && amount <= debt.outstanding;
  const m = useMutation({
    mutationFn: () =>
      payStaffDebt(session, debt.userId, {
        amount: amount ?? 0,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: () => {
      toast.success(t('finance.cash.debtPaid'));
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
      title={t('finance.cash.debtPayTitle')}
      description={debt.name}
      footer={
        <Button
          loading={m.isPending}
          disabled={!ok}
          onClick={() => {
            m.mutate();
          }}
        >
          {t('finance.cash.debtPay')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="flex justify-between text-sm">
          <span className="text-2">{t('finance.cash.debtLeft')}</span>
          <Money value={debt.outstanding} className="font-bold text-danger" suffix />
        </p>
        <ul className="flex flex-col gap-1 text-xs text-3">
          {debt.items.map((i) => (
            <li key={i.id}>
              {fmtDate(i.createdAt)} · {formatMoney(i.amount - i.paid)} — {i.note}
            </li>
          ))}
        </ul>
        <MoneyInput label={t('finance.cash.debtAmount')} value={amount} onValueChange={setAmount} />
        <Textarea
          label={t('finance.cash.debtNote')}
          rows={2}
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
