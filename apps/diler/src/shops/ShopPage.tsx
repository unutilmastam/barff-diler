import { formatTashkentDate, isApiError, useSession } from '@barff/core';
import { formatUzPhone, type Shop } from '@barff/shared';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  MapView,
  Money,
  NavigateButton,
  PageBody,
  PageHeader,
  Skeleton,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, MapPin, Pencil, Phone, ShoppingCart } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useCart } from '../cart/store';
import { MAPS_KEY, shopQuery } from './api';
import { useMapLabels } from './mapLabels';
import { ShopFormSheet } from './ShopFormSheet';
import { ShopAvatar } from './ShopRow';

function paramId(params: unknown): string {
  if (typeof params !== 'object' || params === null || !('id' in params)) return '';
  return typeof params.id === 'string' ? params.id : '';
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border py-2.5 last:border-0">
      <dt className="text-sm text-2">{label}</dt>
      <dd className="text-right font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function ShopSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden>
      <div className="flex items-center gap-3">
        <Skeleton className="size-16 rounded-lg" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </div>
      <Skeleton className="h-12" />
      <Skeleton className="h-48 rounded-lg" />
      <Skeleton className="h-32 rounded-lg" />
    </div>
  );
}

const APPROXIMATE = new Set(['street', 'other', 'range', 'near', 'manual']);

function ShopDetails({ shop }: { shop: Shop }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const labels = useMapLabels();
  const cart = useCart();
  const [editing, setEditing] = useState(false);
  const point = shop.lat !== null && shop.lng !== null ? { lat: shop.lat, lng: shop.lng } : null;
  const available = Math.max(0, shop.creditLimit - shop.debt);

  const startOrder = () => {
    cart.setShop(shop.id);
    void navigate({ to: '/catalog' });
  };

  return (
    <div className="flex flex-col gap-4 md:grid md:grid-cols-2 md:items-start md:gap-6">
      <div className="flex flex-col gap-4">
        <Card padding="md" className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <ShopAvatar shop={shop} className="size-16 rounded-lg" />
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold">{shop.name}</h2>
              <p className="text-sm text-2">{shop.ownerFullName}</p>
              <a
                href={`tel:${shop.ownerPhone}`}
                className="text-sm font-semibold text-primary tabular-nums hover:underline"
              >
                {formatUzPhone(shop.ownerPhone)}
              </a>
            </div>
          </div>
          {shop.status !== 'ACTIVE' ? (
            <p role="status" className="rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">
              {t('shops.page.inactive')}
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Button
              className="col-span-2"
              iconLeft={<ShoppingCart aria-hidden />}
              onClick={startOrder}
              disabled={shop.status !== 'ACTIVE'}
            >
              {t('shops.page.order')}
            </Button>
            <a
              href={`tel:${shop.ownerPhone}`}
              className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-border bg-surface px-3 font-semibold hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none [&_svg]:size-5"
            >
              <Phone aria-hidden />
              {t('shops.page.call')}
            </a>
            <Button
              variant="secondary"
              iconLeft={<Pencil aria-hidden />}
              onClick={() => {
                setEditing(true);
              }}
            >
              {t('shops.page.edit')}
            </Button>
          </div>
        </Card>

        <Card padding="md">
          <dl>
            <Detail label={t('shops.page.debt')} value={<Money value={shop.debt} />} />
            <Detail label={t('shops.page.limit')} value={<Money value={shop.creditLimit} />} />
            <Detail label={t('shops.page.available')} value={<Money value={available} />} />
            <Detail
              label={t('shops.page.lastOrder')}
              value={shop.lastOrderAt ? formatTashkentDate(shop.lastOrderAt) : t('shops.noOrders')}
            />
            {shop.extraPhone ? (
              <Detail
                label={t('shops.form.extraPhone')}
                value={
                  <a href={`tel:${shop.extraPhone}`} className="text-primary hover:underline">
                    {formatUzPhone(shop.extraPhone)}
                  </a>
                }
              />
            ) : null}
            {shop.createdByName ? (
              <Detail label={t('shops.page.createdBy')} value={shop.createdByName} />
            ) : null}
          </dl>
        </Card>
      </div>

      <Card padding="md" className="flex flex-col gap-3">
        <div className="flex items-start gap-2">
          <MapPin aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{shop.addressText}</p>
            {shop.landmark ? <p className="text-sm text-2">{shop.landmark}</p> : null}
            {shop.geoPrecision && APPROXIMATE.has(shop.geoPrecision) ? (
              <p className="mt-1 text-xs text-warning">{t('shops.page.approximate')}</p>
            ) : null}
          </div>
        </div>
        {point ? (
          <>
            <MapView
              apiKey={MAPS_KEY}
              center={point}
              zoom={16}
              interactive={false}
              markers={[{ id: shop.id, ...point, label: shop.name }]}
              labels={labels.map}
              className="h-56"
            />
            <NavigateButton to={{ lat: point.lat, lon: point.lng }} variant="secondary" fullWidth>
              {t('shops.page.route')}
            </NavigateButton>
          </>
        ) : (
          <p className="text-sm text-3">{t('shops.page.noLocation')}</p>
        )}
        <p className="text-xs text-3">{t('shops.page.historySoon')}</p>
      </Card>

      <ShopFormSheet
        open={editing}
        onOpenChange={setEditing}
        mode={{ kind: 'edit', shop }}
        onSaved={() => undefined}
      />
    </div>
  );
}

/** Diler → `/shops/:id` (docs/13 §6): sarlavha kartasi, qarz/limit, xarita, Buyurtma olish · Qo'ng'iroq · Yo'l · Tahrirlash. */
export function ShopPage() {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const params: unknown = useParams({ strict: false });
  const id = paramId(params);
  const shop = useQuery(shopQuery(session, id));

  const back = (
    <IconButton
      variant="ghost"
      label={t('common.back')}
      icon={<ArrowLeft aria-hidden className="size-5" />}
      onClick={() => {
        if (window.history.length > 1) window.history.back();
        else void navigate({ to: '/shops' });
      }}
    />
  );

  let body;
  if (shop.isPending) body = <ShopSkeleton />;
  else if (shop.isError) {
    body =
      isApiError(shop.error) && shop.error.status === 404 ? (
        <EmptyState
          icon={<Icon.DealerShop aria-hidden />}
          title={t('shops.page.notFoundTitle')}
          description={t('shops.page.notFoundText')}
        />
      ) : (
        <ErrorState
          title={t('shops.loadError')}
          description={t('common.networkError')}
          retryLabel={t('common.retry')}
          retrying={shop.isFetching}
          onRetry={() => void shop.refetch()}
        />
      );
  } else body = <ShopDetails shop={shop.data} />;

  return (
    <>
      <PageHeader leading={back} title={shop.data?.name ?? t('nav.shops')} />
      <PageBody>{body}</PageBody>
    </>
  );
}
