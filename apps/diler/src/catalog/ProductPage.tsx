import { useCatalogFormat, useSession } from '@barff/core';
import { lineTotalOf, splitUnits, unitPrice, type CatalogProduct } from '@barff/shared';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  Money,
  PageBody,
  PageHeader,
  ProductArt,
  Skeleton,
  Stepper,
  toast,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cartTotals, maxShown, shownQty, unitsFromShown, useCart } from '../cart/store';
import { catalogQuery } from './api';
import { serverShopId } from '../orders/api';
import { AvailabilityTag } from './AvailabilityTag';
import { CartBar } from './CartBar';
import { UnitToggle } from './UnitToggle';

/** Kod asosidagi marshrutlar turini bermaydi — parametrni xavfsiz o'qiymiz. */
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

function ProductSkeleton() {
  return (
    <div className="grid gap-5 md:grid-cols-2 md:gap-8" aria-hidden>
      <Skeleton className="h-64 rounded-xl md:h-80" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-7 w-4/5" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="mt-2 h-10 w-1/2" />
        <Skeleton className="h-32" />
        <Skeleton className="h-14" />
      </div>
    </div>
  );
}

/** Diler → `/product/:id` (docs/13 §3; B08: mahsulot Sheet'i): katta rasm, ma'lumot, miqdor, "Savatga". */
export function ProductPage() {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const f = useCatalogFormat();
  const cart = useCart();
  const params: unknown = useParams({ strict: false });
  const id = paramId(params);
  const catalog = useQuery(catalogQuery(session, serverShopId(cart.shopId)));
  const product = catalog.data?.items.find((p) => p.id === id);

  const back = (
    <IconButton
      variant="ghost"
      label={t('common.back')}
      icon={<ArrowLeft aria-hidden className="size-5" />}
      onClick={() => {
        if (window.history.length > 1) window.history.back();
        else void navigate({ to: '/catalog' });
      }}
    />
  );

  let body: ReactNode;
  if (catalog.isPending) {
    body = <ProductSkeleton />;
  } else if (catalog.isError) {
    body = (
      <ErrorState
        title={t('catalog.loadError')}
        description={t('common.networkError')}
        retryLabel={t('common.retry')}
        retrying={catalog.isFetching}
        onRetry={() => void catalog.refetch()}
      />
    );
  } else if (product?.packPrice == null) {
    body = (
      <EmptyState
        icon={<Icon.JuiceBottle aria-hidden />}
        title={t('product.notFoundTitle')}
        description={t('product.notFoundText')}
        action={
          <Link
            to="/catalog"
            className="inline-flex min-h-11 items-center rounded-md px-4 font-semibold text-primary hover:bg-primary-soft focus-visible:shadow-ring focus-visible:outline-none"
          >
            {t('product.toCatalog')}
          </Link>
        }
      />
    );
  } else {
    body = <ProductDetails product={product} />;
  }

  return (
    <>
      <PageHeader title={product ? f.name(product.name) : t('nav.catalog')} leading={back} />
      <PageBody className="pb-6">
        {body}
        <CartBar totals={cartTotals(cart.lines, catalog.data?.items ?? [])} />
      </PageBody>
    </>
  );
}

/**
 * Mahsulot ma'lumoti va miqdor (docs/13 §3) — katalogdagi Sheet'da va `/product/:id` sahifasida.
 * `onDone` — savatga qo'shilgach (Sheet'ni yopish).
 */
export function ProductDetails({
  product,
  onDone,
}: {
  product: CatalogProduct;
  onDone?: () => void;
}) {
  const { t } = useTranslation();
  const f = useCatalogFormat();
  const cart = useCart();
  const inCart = cart.lines[product.id] ?? 0;
  const unit = cart.unit;
  const pieceMode = unit === 'PIECE';
  const size = Math.max(product.packSize, 1);
  const inCartShown = shownQty(inCart, size, unit);
  const [qty, setQty] = useState<number | null>(null);
  const value = qty ?? Math.max(1, inCartShown);
  const name = f.name(product.name);
  const price = product.packPrice;
  if (price === null) return null;
  const out = product.availability === 'OUT';
  const changed = inCart > 0 && value !== inCartShown;
  const nextUnits = unitsFromShown(value, inCart, size, unit);
  const next = splitUnits(nextUnits, size);
  const save = () => {
    cart.setQty(product.id, nextUnits);
    setQty(null);
    toast.success(t('product.added'), { description: name });
    onDone?.();
  };
  return (
    <div className="grid gap-5 md:grid-cols-2 md:items-start md:gap-8">
      <ProductArt
        src={product.imageUrl}
        alt={name}
        flavor={product.flavor}
        size="lg"
        eager
        className="md:sticky md:top-6"
      />
      <div className="flex flex-col gap-4">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-2">
              {f.flavor(product.flavor)}
            </span>
            <AvailabilityTag availability={product.availability} className="shadow-none" />
            {product.isMock ? (
              <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-xs font-bold text-3">
                {t('catalog.mock')}
              </span>
            ) : null}
          </div>
          <h2 className="font-heading text-2xl font-bold tracking-tight">{name}</h2>
          <p className="mt-1 text-sm text-2">
            {t('catalog.packInfo', {
              volume: f.volume(product.volumeMl, product.measureUnit),
              count: product.packSize,
            })}
          </p>
        </div>

        <div className="flex items-end justify-between gap-3">
          <div>
            <Money value={price} suffix={false} className="font-display text-3xl font-bold" />
            <span className="block text-sm text-3">{t('units.perPack')}</span>
          </div>
          <div className="text-right">
            <Money
              value={unitPrice(price, product.packSize)}
              suffix={false}
              className="font-semibold"
            />
            <span className="block text-xs text-3">{t('units.perUnit')}</span>
          </div>
        </div>

        <Card className="p-0 px-4">
          <h3 className="sr-only">{t('product.details')}</h3>
          <dl>
            <Detail
              label={t('product.volume')}
              value={f.volume(product.volumeMl, product.measureUnit)}
            />
            <Detail label={t('product.pack')} value={t('units.pcs', { count: product.packSize })} />
            {product.packWeightG ? (
              <Detail
                label={t('product.weight')}
                value={t('product.weightValue', {
                  value: String(Math.round(product.packWeightG / 100) / 10).replace('.', ','),
                })}
              />
            ) : null}
            {product.shelfLifeDays ? (
              <Detail
                label={t('product.shelfLife')}
                value={t('units.days', { count: product.shelfLifeDays })}
              />
            ) : null}
            {product.barcode ? (
              <Detail label={t('product.barcode')} value={product.barcode} />
            ) : null}
          </dl>
        </Card>

        <Card className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <span className="font-semibold">{t('product.quantity')}</span>
            <UnitToggle />
          </div>
          <div className="flex justify-end">
            <Stepper
              size="md"
              value={value}
              min={1}
              max={maxShown(size, unit)}
              disabled={out}
              onChange={setQty}
              label={
                pieceMode ? t('catalog.qtyLabelPieces', { name }) : t('catalog.qtyLabel', { name })
              }
              unit={
                pieceMode ? t('units.pcs', { count: value }) : t('units.packs', { count: value })
              }
              decreaseLabel={t('catalog.decrease')}
              increaseLabel={t('catalog.increase')}
            />
          </div>
          <div className="flex items-baseline justify-between text-sm text-2">
            <span>
              {pieceMode ? f.qty(next.packs, next.loose) : t('units.pcs', { count: nextUnits })}
            </span>
            <span>
              {t('product.total')}:{' '}
              <Money
                value={lineTotalOf(next.packs, next.loose, price, size)}
                className="font-display text-lg font-bold text-1"
              />
            </span>
          </div>
          {inCart > 0 && !changed ? (
            <div className="flex items-center justify-between gap-2 rounded-md bg-primary-soft px-3 py-2">
              <span className="font-semibold text-primary">
                {t('product.inCart', { qty: f.units(inCart, size) })}
              </span>
              <Button
                variant="ghost"
                size="sm"
                iconLeft={<Trash2 aria-hidden className="size-4" />}
                onClick={() => {
                  cart.setQty(product.id, 0);
                  setQty(null);
                  toast(t('product.removed'), { description: name });
                }}
              >
                {t('product.remove')}
              </Button>
            </div>
          ) : (
            <Button size="lg" disabled={out} onClick={save}>
              {out
                ? t('catalog.outOfStock')
                : changed
                  ? t('product.update')
                  : t('product.addToCart')}
            </Button>
          )}
        </Card>
      </div>
    </div>
  );
}
