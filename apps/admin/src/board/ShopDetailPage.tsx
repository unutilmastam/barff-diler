import { errorMessage, useSession } from '@barff/core';
import type { AdminShopDetail, AdminShopPatch } from '@barff/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  MapView,
  Money,
  MoneyInput,
  NavigateButton,
  PageBody,
  PageHeader,
  Select,
  StatCard,
  StatusBadge,
  Switch,
  Textarea,
  buttonClass,
  cn,
  toast,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, Phone, Receipt, ShoppingCart, Trash2, TrendingUp, Wallet } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '../finance/common';
import { fmtDate } from '../finance/format';
import { priceListsQuery } from '../products/api';
import { BOARD_KEY, agentsQuery, deleteShop, patchShop, shopDetailQuery } from './api';
import { MAPS_KEY, SHOP_TONE, SHOP_TONE_DOT, useBoardEdit, useMapLabels } from './format';

function paramId(v: unknown): string {
  if (v && typeof v === 'object' && 'id' in v && typeof v.id === 'string') return v.id;
  return '';
}

/** Magazin profili (admin): ma'lumot, ko'rsatkichlar, so'nggi buyurtmalar, boshqaruv. */
export function ShopDetailPage() {
  const { t } = useTranslation();
  const session = useSession();
  const id = paramId(useParams({ strict: false }));
  const q = useQuery({ ...shopDetailQuery(session, id), enabled: id !== '' });
  const labels = useMapLabels();
  return (
    <>
      <PageHeader
        leading={
          <Link
            to="/shops"
            aria-label={t('board.back')}
            className={cn(buttonClass('ghost'), 'size-11 shrink-0 px-0')}
          >
            <ArrowLeft aria-hidden className="size-5" />
          </Link>
        }
        title={q.data?.shop.name ?? t('board.shops.title')}
        subtitle={q.data ? `${q.data.shop.ownerFullName} · ${q.data.shop.phone}` : undefined}
      />
      <PageBody className="space-y-4">
        <QueryState
          pending={q.isPending}
          error={q.isError ? q.error : null}
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        >
          {() => {
            if (!q.data) return null;
            const { shop, stats, recentOrders } = q.data;
            return (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
                <div className="flex flex-col gap-4">
                  <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                    <StatCard
                      label={t('board.shop.debt')}
                      value={<Money value={shop.debt} short />}
                      icon={<Wallet />}
                      tone={shop.debt > shop.creditLimit ? 'danger' : 'warning'}
                      delta={t('board.shop.limit', {
                        sum: shop.creditLimit.toLocaleString('ru-RU'),
                      })}
                      deltaTone="neutral"
                    />
                    <StatCard
                      label={t('board.shop.volume')}
                      value={<Money value={shop.monthlyVolume} short />}
                      icon={<TrendingUp />}
                    />
                    <StatCard
                      label={t('board.shop.orders')}
                      value={stats.orders}
                      icon={<ShoppingCart />}
                      tone="info"
                    />
                    <StatCard
                      label={t('board.shop.avgCheck')}
                      value={<Money value={stats.avgCheck} short />}
                      icon={<Receipt />}
                      tone="neutral"
                    />
                  </div>
                  <Card padding="lg" className="flex flex-col gap-3">
                    {shop.photoUrl || shop.ownerPhotoUrl ? (
                      <div className="flex flex-wrap gap-3">
                        {shop.ownerPhotoUrl ? (
                          <Photo
                            src={shop.ownerPhotoUrl}
                            label={t('board.shop.ownerPhoto')}
                            round
                          />
                        ) : null}
                        {shop.photoUrl ? (
                          <Photo src={shop.photoUrl} label={t('board.shop.shopPhoto')} />
                        ) : null}
                      </div>
                    ) : null}
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden
                        className={cn('size-2.5 rounded-full', SHOP_TONE_DOT[shop.tone])}
                      />
                      <span className="text-sm font-semibold">{t(`board.tone.${shop.tone}`)}</span>
                      {shop.sleeping ? (
                        <span className="rounded-full bg-surface-2 px-2 text-xs text-2">
                          {t('board.shop.sleeping')}
                        </span>
                      ) : null}
                    </div>
                    <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
                      <Row k={t('board.shop.address')} v={shop.addressText} />
                      <Row k={t('board.shop.landmark')} v={shop.landmark ?? '—'} />
                      <Row k={t('board.shop.region')} v={`${shop.region}, ${shop.district}`} />
                      <Row k={t('board.shop.inn')} v={shop.inn ?? '—'} />
                      <Row k={t('board.shop.extraPhone')} v={shop.extraPhone ?? '—'} />
                      <Row k={t('board.shop.priceList')} v={shop.priceListName} />
                      <Row k={t('board.shop.agent')} v={shop.agentName ?? '—'} />
                      <Row k={t('board.shop.createdBy')} v={shop.createdByName ?? '—'} />
                      <Row k={t('board.shop.createdAt')} v={fmtDate(shop.createdAt)} />
                      <Row
                        k={t('board.shop.lastOrder')}
                        v={shop.lastOrderAt ? fmtDate(shop.lastOrderAt) : '—'}
                      />
                    </dl>
                    <div className="flex flex-wrap gap-2">
                      <a href={`tel:${shop.phone}`} className={buttonClass('secondary', 'sm')}>
                        <Phone aria-hidden className="size-4" />
                        {t('board.shop.call')}
                      </a>
                      {shop.lat !== null && shop.lng !== null ? (
                        <NavigateButton
                          to={{ lat: shop.lat, lon: shop.lng }}
                          variant="secondary"
                          size="sm"
                        >
                          {t('board.shop.route')}
                        </NavigateButton>
                      ) : null}
                    </div>
                  </Card>
                  <Card padding="lg" className="flex flex-col gap-2">
                    <h2 className="font-heading text-base font-bold">{t('board.shop.recent')}</h2>
                    {recentOrders.length === 0 ? (
                      <p className="text-sm text-3">{t('board.day.noOrders')}</p>
                    ) : (
                      <ul className="flex flex-col divide-y divide-border">
                        {recentOrders.map((o) => (
                          <li key={o.id}>
                            <Link
                              to="/orders/$id"
                              params={{ id: o.id }}
                              className="flex min-h-12 items-center gap-3 py-2 hover:bg-surface-2"
                            >
                              <span className="w-20 shrink-0 text-xs text-3 tabular-nums">
                                {fmtDate(o.createdAt)}
                              </span>
                              <span className="flex-1 font-mono text-xs">{o.number}</span>
                              <StatusBadge status={o.status} size="sm" />
                              <Money value={o.total} className="text-sm font-semibold" />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                </div>
                <div className="flex flex-col gap-4">
                  {shop.lat !== null && shop.lng !== null ? (
                    <MapView
                      apiKey={MAPS_KEY}
                      center={{ lat: shop.lat, lng: shop.lng }}
                      zoom={15}
                      markers={[
                        {
                          id: shop.id,
                          lat: shop.lat,
                          lng: shop.lng,
                          label: shop.name,
                          tone: SHOP_TONE[shop.tone],
                        },
                      ]}
                      interactive={false}
                      labels={labels}
                      className="h-56"
                    />
                  ) : (
                    <p className="rounded-lg border border-dashed border-border p-4 text-sm text-3">
                      {t('board.shops.noLocation')}
                    </p>
                  )}
                  <ManageCard key={q.dataUpdatedAt} detail={q.data} />
                </div>
              </div>
            );
          }}
        </QueryState>
      </PageBody>
    </>
  );
}

/** B67: magazin yoki egasining rasmi (bosilsa — to'liq o'lchamda ochiladi). */
function Photo({ src, label, round = false }: { src: string; label: string; round?: boolean }) {
  return (
    <a
      href={src}
      target="_blank"
      rel="noreferrer"
      className="flex flex-col items-center gap-1 rounded-lg focus-visible:shadow-ring focus-visible:outline-none"
    >
      <img
        src={src}
        alt={label}
        loading="lazy"
        decoding="async"
        className={cn('size-20 bg-surface-2 object-cover', round ? 'rounded-full' : 'rounded-lg')}
      />
      <span className="text-xs text-3">{label}</span>
    </a>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-3">{k}</dt>
      <dd className="break-words">{v}</dd>
    </div>
  );
}

/** Boshqaruv: holat, narx turi, biriktirilgan agent, minimal buyurtma, izoh. */
function ManageCard({ detail }: { detail: AdminShopDetail }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const canEdit = useBoardEdit();
  const shop = detail.shop;
  const priceLists = useQuery({ ...priceListsQuery(session), enabled: canEdit });
  const agents = useQuery({ ...agentsQuery(session), enabled: canEdit });
  const [v, setV] = useState<Required<AdminShopPatch>>({
    status: shop.status,
    priceListId: shop.priceListId,
    assignedAgentId: shop.assignedAgentId,
    minOrderAmount: shop.minOrderAmount,
    notes: shop.notes,
    creditLimit: shop.creditLimit,
  });
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const remove = useMutation({
    mutationFn: () => deleteShop(session, shop.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: BOARD_KEY });
      toast.success(t('board.shop.deleted'));
      void navigate({ to: '/shops' });
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });
  const save = useMutation({
    mutationFn: () => {
      const body: AdminShopPatch = {};
      if (v.status !== shop.status) body.status = v.status;
      if (v.priceListId !== shop.priceListId) body.priceListId = v.priceListId;
      if (v.assignedAgentId !== shop.assignedAgentId) body.assignedAgentId = v.assignedAgentId;
      if (v.minOrderAmount !== shop.minOrderAmount) body.minOrderAmount = v.minOrderAmount;
      if (v.creditLimit !== shop.creditLimit) body.creditLimit = v.creditLimit;
      const notes = v.notes?.trim() ? v.notes.trim() : null;
      if (notes !== shop.notes) body.notes = notes;
      return patchShop(session, shop.id, body);
    },
    onSuccess: (next) => {
      qc.setQueryData(shopDetailQuery(session, shop.id).queryKey, next);
      void qc.invalidateQueries({ queryKey: BOARD_KEY });
      toast.success(t('board.saved'));
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  if (!canEdit) {
    return (
      <Card padding="lg" className="flex flex-col gap-2 text-sm">
        <h2 className="font-heading text-base font-bold">{t('board.shop.manage')}</h2>
        <p className="text-3">{t('board.readOnly')}</p>
        {shop.notes ? <p className="whitespace-pre-wrap">{shop.notes}</p> : null}
      </Card>
    );
  }
  return (
    <Card padding="lg">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <h2 className="font-heading text-base font-bold">{t('board.shop.manage')}</h2>
        <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
          {t('board.shop.blockedLabel')}
          <Switch
            checked={v.status === 'BLOCKED'}
            onCheckedChange={(on) => {
              setV({ ...v, status: on ? 'BLOCKED' : 'ACTIVE' });
            }}
          />
        </label>
        <Select
          label={t('board.shop.priceList')}
          value={String(v.priceListId)}
          onValueChange={(x) => {
            setV({ ...v, priceListId: Number(x) });
          }}
          options={(priceLists.data ?? [{ id: shop.priceListId, name: shop.priceListName }]).map(
            (p) => ({ value: String(p.id), label: p.name }),
          )}
        />
        <Select
          label={t('board.shop.agent')}
          value={v.assignedAgentId ?? '_none'}
          onValueChange={(x) => {
            setV({ ...v, assignedAgentId: x === '_none' ? null : x });
          }}
          options={[
            { value: '_none', label: t('board.shop.noAgent') },
            ...(agents.data?.items ?? []).map((a) => ({ value: a.id, label: a.name })),
            ...(v.assignedAgentId &&
            !(agents.data?.items ?? []).some((a) => a.id === v.assignedAgentId)
              ? [{ value: v.assignedAgentId, label: shop.agentName ?? v.assignedAgentId }]
              : []),
          ]}
        />
        <MoneyInput
          label={t('board.shop.creditLimit')}
          hint={t('board.shop.creditLimitHint')}
          value={v.creditLimit}
          onValueChange={(x) => {
            setV({ ...v, creditLimit: x ?? 0 });
          }}
        />
        <MoneyInput
          label={t('board.shop.minOrder')}
          hint={t('board.shop.minOrderHint')}
          value={v.minOrderAmount}
          onValueChange={(x) => {
            setV({ ...v, minOrderAmount: x });
          }}
        />
        <Textarea
          label={t('board.shop.notes')}
          value={v.notes ?? ''}
          maxLength={1000}
          onChange={(e) => {
            setV({ ...v, notes: e.target.value });
          }}
        />
        <Button type="submit" loading={save.isPending} className="self-start">
          {t('board.save')}
        </Button>
      </form>
      <div className="mt-4 border-t border-border pt-4">
        <Button
          variant="danger"
          iconLeft={<Trash2 aria-hidden />}
          loading={remove.isPending}
          onClick={() => {
            setConfirmDelete(true);
          }}
        >
          {t('board.shop.delete')}
        </Button>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        tone="danger"
        title={t('board.shop.deleteTitle', { name: shop.name })}
        description={t('board.shop.deleteText')}
        confirmLabel={t('board.shop.delete')}
        onConfirm={async () => {
          await remove.mutateAsync().catch(() => undefined);
        }}
      />
    </Card>
  );
}
