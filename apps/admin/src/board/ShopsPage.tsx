import { errorMessage, useSession } from '@barff/core';
import type { AdminShopRow, ShopRequest } from '@barff/shared';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Money,
  PageBody,
  PageHeader,
  SegmentedControl,
  Tabs,
  TabsList,
  TabsTrigger,
  buttonClass,
  cn,
  toast,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FilePen,
  Map as MapIcon,
  MapPinOff,
  Store,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '../finance/common';
import { fmtDate, fmtDateTime } from '../finance/format';
import { BOARD_KEY, decideRequest, requestsQuery, shopsQuery, type ShopListFilter } from './api';
import { useBoardEdit } from './format';

/** Admin → Magazinlar: ro'yxat va o'zgartirish so'rovlari (docs/06, v2 docs/00). */
export function ShopsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'list' | 'requests'>('list');
  const session = useSession();
  const pending = useQuery(requestsQuery(session)).data?.items.length ?? 0;
  return (
    <>
      <PageHeader
        title={t('board.shops.title')}
        subtitle={t('board.shops.subtitle')}
        actions={
          <Link to="/map" className={buttonClass('secondary', 'sm')}>
            <MapIcon aria-hidden className="size-4" />
            {t('nav.shopMap')}
          </Link>
        }
      />
      <PageBody className="space-y-4">
        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v === 'requests' ? 'requests' : 'list');
          }}
        >
          <TabsList aria-label={t('board.shops.title')}>
            <TabsTrigger value="list">
              <Store aria-hidden />
              {t('board.shops.tabs.list')}
            </TabsTrigger>
            <TabsTrigger value="requests">
              <FilePen aria-hidden />
              {t('board.shops.tabs.requests')}
              {pending > 0 ? (
                <span className="rounded-full bg-danger px-1.5 text-[11px] text-on-primary">
                  {pending}
                </span>
              ) : null}
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div role="tabpanel" aria-label={t(`board.shops.tabs.${tab}`)}>
          {tab === 'list' ? <ShopList /> : <Requests />}
        </div>
      </PageBody>
    </>
  );
}

function ShopList() {
  const { t } = useTranslation();
  const session = useSession();
  const [f, setF] = useState<ShopListFilter>({ q: '', status: '', page: 1 });
  const q = useQuery(shopsQuery(session, f));
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / q.data.pageSize)) : 1;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <Input
          type="search"
          label={t('board.shops.search')}
          value={f.q}
          onChange={(e) => {
            setF({ ...f, q: e.target.value, page: 1 });
          }}
          containerClassName="min-w-60 flex-1"
        />
        <SegmentedControl
          aria-label={t('board.shops.status')}
          size="sm"
          value={f.status || 'all'}
          onValueChange={(v) => {
            setF({ ...f, status: v === 'ACTIVE' || v === 'BLOCKED' ? v : '', page: 1 });
          }}
          items={[
            { value: 'all', label: t('board.map.all') },
            { value: 'ACTIVE', label: t('board.shops.active') },
            { value: 'BLOCKED', label: t('board.shops.blocked') },
          ]}
        />
      </div>
      <QueryState
        pending={q.isPending}
        error={q.isError ? q.error : null}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      >
        {() =>
          !q.data ? null : q.data.items.length === 0 ? (
            <EmptyState
              icon={<Store aria-hidden />}
              title={t('board.shops.empty')}
              description={t('board.shops.emptyText')}
            />
          ) : (
            <>
              <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {q.data.items.map((s) => (
                  <li key={s.id}>
                    <ShopRowCard shop={s} />
                  </li>
                ))}
              </ul>
              {pages > 1 ? (
                <nav
                  className="flex items-center justify-center gap-3"
                  aria-label={t('board.pager')}
                >
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={f.page <= 1}
                    aria-label={t('board.prev')}
                    onClick={() => {
                      setF({ ...f, page: f.page - 1 });
                    }}
                  >
                    <ChevronLeft aria-hidden />
                  </Button>
                  <span className="text-sm tabular-nums">
                    {f.page} / {pages}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={f.page >= pages}
                    aria-label={t('board.next')}
                    onClick={() => {
                      setF({ ...f, page: f.page + 1 });
                    }}
                  >
                    <ChevronRight aria-hidden />
                  </Button>
                </nav>
              ) : null}
            </>
          )
        }
      </QueryState>
    </div>
  );
}

function ShopRowCard({ shop }: { shop: AdminShopRow }) {
  const { t } = useTranslation();
  const over = shop.debt > 0 && shop.debt > shop.creditLimit;
  return (
    <Link
      to="/shops/$id"
      params={{ id: shop.id }}
      className={cn(
        'flex flex-col gap-1.5 rounded-lg border border-l-[3px] border-border bg-surface p-3 shadow-xs transition-shadow hover:shadow-md focus-visible:shadow-ring focus-visible:outline-none',
        shop.status === 'BLOCKED' ? 'border-l-fg-3' : over ? 'border-l-danger' : 'border-l-success',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0">
          <span className="block truncate font-semibold">{shop.name}</span>
          <span className="block truncate text-xs text-3">
            {shop.ownerFullName} · {shop.district}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {shop.hasLocation ? null : (
            <MapPinOff aria-label={t('board.shops.noLocation')} className="size-4 text-warning" />
          )}
          {shop.pendingRequests > 0 ? (
            <FilePen aria-label={t('board.shops.tabs.requests')} className="size-4 text-info" />
          ) : null}
          {shop.status === 'BLOCKED' ? (
            <span className="rounded-full bg-surface-2 px-2 text-[11px] font-semibold text-2">
              {t('board.shops.blocked')}
            </span>
          ) : null}
        </span>
      </div>
      <div className="flex items-baseline justify-between text-xs text-3">
        <span>
          {shop.agentName ?? '—'} · {shop.priceListName}
        </span>
        <span className={cn('font-semibold', over ? 'text-danger' : 'text-1')}>
          {shop.debt > 0 ? <Money value={shop.debt} /> : t('board.shops.noDebt')}
        </span>
      </div>
      <span className="text-xs text-3">
        {t('board.shop.lastOrder')}: {shop.lastOrderAt ? fmtDate(shop.lastOrderAt) : '—'}
      </span>
    </Link>
  );
}

function Requests() {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const canEdit = useBoardEdit();
  const q = useQuery(requestsQuery(session));
  const decide = useMutation({
    mutationFn: (v: { id: string; decision: 'APPROVE' | 'REJECT' }) =>
      decideRequest(session, v.id, v.decision),
    onSuccess: (_d, v) => {
      toast.success(t(v.decision === 'APPROVE' ? 'board.shops.approved' : 'board.shops.rejected'));
      void qc.invalidateQueries({ queryKey: BOARD_KEY });
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });
  return (
    <QueryState
      pending={q.isPending}
      error={q.isError ? q.error : null}
      onRetry={() => void q.refetch()}
      retrying={q.isFetching}
    >
      {() =>
        !q.data ? null : q.data.items.length === 0 ? (
          <EmptyState
            icon={<FilePen aria-hidden />}
            title={t('board.shops.noRequests')}
            description={t('board.shops.noRequestsText')}
          />
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {q.data.items.map((r) => (
              <li key={r.id}>
                <RequestCard
                  r={r}
                  canEdit={canEdit}
                  busy={decide.isPending && decide.variables.id === r.id}
                  onDecide={(decision) => {
                    decide.mutate({ id: r.id, decision });
                  }}
                />
              </li>
            ))}
          </ul>
        )
      }
    </QueryState>
  );
}

function RequestCard({
  r,
  canEdit,
  busy,
  onDecide,
}: {
  r: ShopRequest;
  canEdit: boolean;
  busy: boolean;
  onDecide: (d: 'APPROVE' | 'REJECT') => void;
}) {
  const { t } = useTranslation();
  return (
    <Card padding="md" className="flex flex-col gap-3">
      <div>
        <Link to="/shops/$id" params={{ id: r.shopId }} className="font-semibold hover:underline">
          {r.shopName}
        </Link>
        <p className="text-xs text-3">
          {r.requestedBy} · {fmtDateTime(r.createdAt)}
        </p>
      </div>
      <dl className="flex flex-col gap-1.5 text-sm">
        {r.changes.map((c) => (
          <div key={c.field} className="grid grid-cols-[8rem_1fr] gap-2">
            <dt className="text-xs text-3">{c.field}</dt>
            <dd>
              <span className="text-3 line-through">{c.from || '—'}</span>{' '}
              <span className="font-semibold">→ {c.to || '—'}</span>
            </dd>
          </div>
        ))}
      </dl>
      {canEdit ? (
        <div className="flex gap-2">
          <Button
            size="sm"
            loading={busy}
            iconLeft={<Check aria-hidden />}
            onClick={() => {
              onDecide('APPROVE');
            }}
          >
            {t('board.shops.approve')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            iconLeft={<X aria-hidden />}
            onClick={() => {
              onDecide('REJECT');
            }}
          >
            {t('board.shops.reject')}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
