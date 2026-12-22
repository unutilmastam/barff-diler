import { useSession } from '@barff/core';
import {
  KANBAN_COLUMNS,
  ORDER_STATUS_META,
  ORDER_STATUS_VALUES,
  PAYMENT_METHODS,
  formatMoney,
  kanbanColumnOf,
  type AdminOrderCard,
  type KanbanColumn,
} from '@barff/shared';
import {
  Chip,
  DataTable,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  Input,
  PageBody,
  PageHeader,
  SegmentedControl,
  Select,
  Skeleton,
  StatusBadge,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cn,
  toast,
  useIsPhone,
  type ColumnDef,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Bell, BellOff, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FailedOrdersPanel } from '@barff/core/failed';
import { EMPTY_FILTER, adminOrdersQuery, rememberOrderSequence, type OrdersFilter } from './api';
import { formatDay } from './format';
import { OrderCard } from './OrderCard';
import { useLastEventText } from './lastEvent';
import { playNewOrder, setSoundEnabled, soundEnabled, unlockSound } from './sound';

type View = 'kanban' | 'table';
const VIEW_KEY = 'barff-admin-orders-view';
const FRESH_MS = 8_000;

function initialView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'kanban';
  } catch {
    return 'kanban';
  }
}

/** Admin → Buyurtmalar (docs/06 /admin/orders): Kanban ⇄ Jadval, filtrlar, yangi buyurtma signali. */
export function OrdersPage() {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const phone = useIsPhone();
  const [view, setView] = useState<View>(initialView);
  const [filter, setFilter] = useState<OrdersFilter>(EMPTY_FILTER);
  const [search, setSearch] = useState('');
  const [sound, setSound] = useState(soundEnabled);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const seen = useRef<Set<string> | null>(null);

  // Qidiruv — 300 ms kechikish bilan.
  useEffect(() => {
    const h = setTimeout(() => {
      setFilter((f) => (f.q === search ? f : { ...f, q: search }));
    }, 300);
    return () => {
      clearTimeout(h);
    };
  }, [search]);

  const list = useQuery(adminOrdersQuery(session, filter));
  const items = useMemo(() => list.data?.items ?? [], [list.data]);

  // Yangi NEW buyurtma — ovoz + karta "yonib" chiqadi (birinchi yuklashda emas).
  useEffect(() => {
    if (!list.data) return;
    const ids = new Set(items.filter((o) => o.status === 'NEW').map((o) => o.id));
    if (seen.current === null) {
      seen.current = ids;
      return;
    }
    const prev = seen.current;
    const arrived = items.filter((o) => o.status === 'NEW' && !prev.has(o.id));
    for (const id of ids) prev.add(id);
    if (arrived.length === 0) return;
    if (soundEnabled()) playNewOrder();
    const first = arrived[0];
    if (first) toast(t('adminOrders.newArrived', { number: first.number, shop: first.shopName }));
    setFresh((s) => new Set([...s, ...arrived.map((o) => o.id)]));
    const h = setTimeout(() => {
      setFresh((s) => new Set([...s].filter((id) => !arrived.some((o) => o.id === id))));
    }, FRESH_MS);
    return () => {
      clearTimeout(h);
    };
  }, [list.data, items, t]);

  useEffect(() => {
    rememberOrderSequence(items.map((o) => o.id));
  }, [items]);

  const changeView = (v: string) => {
    const next: View = v === 'table' ? 'table' : 'kanban';
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // saqlanmaydi
    }
  };

  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    setSoundEnabled(next);
    if (next) unlockSound();
  };

  const set = <K extends keyof OrdersFilter>(key: K, value: OrdersFilter[K]) => {
    setFilter((f) => ({ ...f, [key]: value }));
  };
  const dirty =
    JSON.stringify({ ...filter, q: '' }) !== JSON.stringify({ ...EMPTY_FILTER, q: '' }) ||
    search !== '';

  const agents = list.data?.agents ?? [];
  const couriers = list.data?.couriers ?? [];

  const filters = (
    <div className="flex flex-wrap items-end gap-2">
      <Input
        type="search"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
        }}
        placeholder={t('adminOrders.filter.search')}
        aria-label={t('adminOrders.filter.searchLabel')}
        iconLeft={<Search aria-hidden />}
        containerClassName="w-full sm:w-64"
      />
      <Select
        className="w-[calc(50%-0.25rem)] sm:w-40"
        label={t('adminOrders.filter.date')}
        value={filter.date}
        onValueChange={(v) => {
          set('date', v === 'today' || v === 'tomorrow' ? v : 'all');
        }}
        options={[
          { value: 'all', label: t('adminOrders.filter.allDates') },
          { value: 'today', label: t('adminOrders.filter.today') },
          { value: 'tomorrow', label: t('adminOrders.filter.tomorrow') },
        ]}
      />
      {view === 'table' ? (
        <Select
          className="w-[calc(50%-0.25rem)] sm:w-40"
          label={t('adminOrders.filter.status')}
          value={filter.status || '-'}
          onValueChange={(v) => {
            const st = ORDER_STATUS_VALUES.find((s) => s === v);
            set('status', st ?? '');
          }}
          options={[
            { value: '-', label: t('adminOrders.filter.allStatuses') },
            ...ORDER_STATUS_VALUES.map((s) => ({ value: s, label: ORDER_STATUS_META[s].label })),
          ]}
        />
      ) : null}
      <Select
        className="w-[calc(50%-0.25rem)] sm:w-40"
        label={t('adminOrders.filter.agent')}
        value={filter.agentId || '-'}
        onValueChange={(v) => {
          set('agentId', v === '-' ? '' : v);
        }}
        options={[
          { value: '-', label: t('adminOrders.filter.allAgents') },
          ...agents.map((a) => ({ value: a.id, label: a.name })),
        ]}
      />
      <Select
        className="w-[calc(50%-0.25rem)] sm:w-40"
        label={t('adminOrders.filter.courier')}
        value={filter.courierId || '-'}
        onValueChange={(v) => {
          set('courierId', v === '-' ? '' : v);
        }}
        options={[
          { value: '-', label: t('adminOrders.filter.allCouriers') },
          ...couriers.map((c) => ({ value: c.id, label: c.name })),
        ]}
      />
      <Select
        className="w-[calc(50%-0.25rem)] sm:w-40"
        label={t('adminOrders.filter.payment')}
        value={filter.paymentMethod || '-'}
        onValueChange={(v) => {
          set('paymentMethod', v === '-' ? '' : v);
        }}
        options={[
          { value: '-', label: t('adminOrders.filter.allPayments') },
          ...PAYMENT_METHODS.map((m) => ({ value: m, label: t(`adminOrders.pay.${m}`) })),
        ]}
      />
      {view === 'table' ? (
        <Chip
          selected={filter.finished}
          onSelectedChange={(v) => {
            set('finished', v);
          }}
          className="mb-0.5"
        >
          {t('adminOrders.filter.finished')}
        </Chip>
      ) : null}
      {dirty ? (
        <button
          type="button"
          className="mb-0.5 min-h-11 rounded-md px-3 text-sm font-semibold text-primary hover:bg-primary-soft focus-visible:shadow-ring focus-visible:outline-none"
          onClick={() => {
            setFilter(EMPTY_FILTER);
            setSearch('');
          }}
        >
          {t('adminOrders.filter.reset')}
        </button>
      ) : null}
    </div>
  );

  let content;
  if (list.isPending) {
    content = <BoardSkeleton />;
  } else if (list.isError) {
    content = (
      <ErrorState
        title={t('adminOrders.loadError')}
        description={t('common.networkError')}
        retryLabel={t('common.retry')}
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
      />
    );
  } else if (items.length === 0 && view === 'kanban') {
    content = (
      <EmptyState
        icon={<Icon.OrderNew aria-hidden />}
        title={t('adminOrders.emptyTitle')}
        description={t('adminOrders.emptyText')}
      />
    );
  } else if (view === 'table') {
    content = (
      <OrdersTable
        items={items}
        onOpen={(o) => void navigate({ to: '/orders/$id', params: { id: o.id } })}
      />
    );
  } else if (phone) {
    content = <PhoneBoard items={items} fresh={fresh} />;
  } else {
    content = <Board items={items} fresh={fresh} />;
  }

  return (
    <>
      <PageHeader
        title={t('adminOrders.title')}
        actions={
          <>
            <IconButton
              variant="ghost"
              label={sound ? t('adminOrders.sound.on') : t('adminOrders.sound.off')}
              aria-pressed={sound}
              icon={sound ? <Bell aria-hidden /> : <BellOff aria-hidden />}
              onClick={toggleSound}
            />
            <SegmentedControl
              aria-label={t('adminOrders.view.label')}
              value={view}
              onValueChange={changeView}
              items={[
                { value: 'kanban', label: t('adminOrders.view.kanban') },
                { value: 'table', label: t('adminOrders.view.table') },
              ]}
            />
          </>
        }
      />
      <PageBody className="flex flex-col gap-4">
        <FailedOrdersPanel />
        {filters}
        {content}
      </PageBody>
    </>
  );
}

function group(items: readonly AdminOrderCard[]): Record<KanbanColumn, AdminOrderCard[]> {
  const out: Record<KanbanColumn, AdminOrderCard[]> = {
    NEW: [],
    CONFIRMED: [],
    PICKING: [],
    READY: [],
    ON_THE_WAY: [],
  };
  for (const o of items) {
    const col = kanbanColumnOf(o.status);
    if (col) out[col].push(o);
  }
  return out;
}

const colDot: Record<KanbanColumn, string> = {
  NEW: 'bg-st-new',
  CONFIRMED: 'bg-st-confirmed',
  PICKING: 'bg-st-picking',
  READY: 'bg-st-ready',
  ON_THE_WAY: 'bg-st-way',
};

function Board({ items, fresh }: { items: readonly AdminOrderCard[]; fresh: ReadonlySet<string> }) {
  const { t } = useTranslation();
  const cols = group(items);
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 md:-mx-6 md:px-6">
      <div className="grid min-w-[880px] grid-cols-5 gap-3">
        {KANBAN_COLUMNS.map((c) => (
          <section
            key={c}
            aria-label={t(`adminOrders.col.${c}`)}
            data-kanban-column={c}
            className="flex min-w-0 flex-col gap-2 rounded-lg bg-surface-2/70 p-2"
          >
            <h2 className="flex items-center gap-2 px-1.5 pt-1 pb-0.5 text-[13px] font-semibold text-1">
              <span aria-hidden className={cn('size-2 rounded-full', colDot[c])} />
              {t(`adminOrders.col.${c}`)}
              <span className="ml-auto text-xs font-medium text-3 tabular-nums">
                {cols[c].length}
              </span>
            </h2>
            {cols[c].length === 0 ? (
              <p className="px-1 py-6 text-center text-sm text-3">{t('adminOrders.empty')}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {cols[c].map((o) => (
                  <li key={o.id}>
                    <OrderCard order={o} fresh={fresh.has(o.id)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

/** Telefonda Kanban → tablar (docs/06). */
function PhoneBoard({
  items,
  fresh,
}: {
  items: readonly AdminOrderCard[];
  fresh: ReadonlySet<string>;
}) {
  const { t } = useTranslation();
  const cols = group(items);
  const first = KANBAN_COLUMNS.find((c) => cols[c].length > 0) ?? 'NEW';
  return (
    <Tabs defaultValue={first}>
      <TabsList aria-label={t('adminOrders.phoneTabs')} className="w-full overflow-x-auto">
        {KANBAN_COLUMNS.map((c) => (
          <TabsTrigger key={c} value={c} className="shrink-0">
            {t(`adminOrders.col.${c}`)} ({cols[c].length})
          </TabsTrigger>
        ))}
      </TabsList>
      {KANBAN_COLUMNS.map((c) => (
        <TabsContent key={c} value={c} className="pt-3">
          {cols[c].length === 0 ? (
            <EmptyState
              icon={<Icon.OrderNew aria-hidden />}
              title={t('adminOrders.emptyTitle')}
              description={t('adminOrders.emptyText')}
            />
          ) : (
            <ul className="flex flex-col gap-2">
              {cols[c].map((o) => (
                <li key={o.id}>
                  <OrderCard order={o} fresh={fresh.has(o.id)} />
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}

function OrdersTable({
  items,
  onOpen,
}: {
  items: readonly AdminOrderCard[];
  onOpen: (o: AdminOrderCard) => void;
}) {
  const { t } = useTranslation();
  const lastEventText = useLastEventText();
  const columns = useMemo<ColumnDef<AdminOrderCard>[]>(
    () => [
      {
        id: 'number',
        accessorFn: (o) => `${o.number} ${o.shopName}`,
        header: t('adminOrders.columns.number'),
        meta: { label: t('adminOrders.columns.number') },
        enableHiding: false,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold">{row.original.number}</span>
        ),
      },
      {
        id: 'shop',
        accessorFn: (o) => o.shopName,
        header: t('adminOrders.columns.shop'),
        meta: { label: t('adminOrders.columns.shop') },
        cell: ({ row }) => (
          <span className="block max-w-56 truncate font-semibold">{row.original.shopName}</span>
        ),
      },
      {
        id: 'agent',
        accessorFn: (o) => o.agent?.name ?? '',
        header: t('adminOrders.columns.agent'),
        meta: { label: t('adminOrders.columns.agent') },
      },
      {
        id: 'status',
        accessorFn: (o) => ORDER_STATUS_VALUES.indexOf(o.status),
        header: t('adminOrders.columns.status'),
        meta: { label: t('adminOrders.columns.status') },
        cell: ({ row }) => <StatusBadge status={row.original.status} size="sm" />,
      },
      {
        id: 'delivery',
        accessorFn: (o) => `${o.deliveryDate} ${o.deliverySlot}`,
        header: t('adminOrders.columns.delivery'),
        meta: { label: t('adminOrders.columns.delivery') },
        cell: ({ row }) =>
          `${formatDay(row.original.deliveryDate)} · ${row.original.deliverySlot.replace('-', '–')}`,
      },
      {
        id: 'total',
        accessorFn: (o) => o.total,
        header: t('adminOrders.columns.total'),
        meta: { label: t('adminOrders.columns.total'), align: 'right' },
        cell: ({ row }) => <span className="tabular-nums">{formatMoney(row.original.total)}</span>,
      },
      {
        id: 'last',
        accessorFn: (o) => o.lastEvent?.at ?? '',
        header: t('adminOrders.columns.last'),
        meta: { label: t('adminOrders.columns.last') },
        cell: ({ row }) => (
          <span className="block max-w-64 truncate text-xs text-2">
            {lastEventText(row.original.lastEvent)}
          </span>
        ),
      },
    ],
    [t, lastEventText],
  );
  return (
    <DataTable
      data={items}
      columns={columns}
      getRowId={(o) => o.id}
      onRowClick={onOpen}
      emptyIcon={<Icon.OrderNew aria-hidden />}
      emptyTitle={t('adminOrders.emptyTitle')}
      emptyDescription={t('adminOrders.emptyText')}
      renderCard={(o) => <TableCard order={o} />}
    />
  );
}

function TableCard({ order }: { order: AdminOrderCard }) {
  const lastEventText = useLastEventText();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-semibold">{order.number}</span>
        <StatusBadge status={order.status} size="sm" />
      </div>
      <p className="truncate font-semibold">{order.shopName}</p>
      <p className="flex justify-between text-sm text-2">
        <span>{formatDay(order.deliveryDate)}</span>
        <span className="font-semibold text-1 tabular-nums">{formatMoney(order.total)}</span>
      </p>
      <p className="truncate text-xs text-3">{lastEventText(order.lastEvent)}</p>
    </div>
  );
}

function BoardSkeleton() {
  return (
    <div className={cn('grid gap-3 md:grid-cols-5')} aria-busy="true">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-lg bg-surface-2 p-2">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ))}
    </div>
  );
}
