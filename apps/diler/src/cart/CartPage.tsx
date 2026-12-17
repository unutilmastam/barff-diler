import { useSession } from '@barff/core';
import {
  Button,
  EmptyState,
  ErrorState,
  Icon,
  PageBody,
  PageHeader,
  Skeleton,
  SkeletonGroup,
  buttonClass,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { catalogQuery } from '../catalog/api';
import { serverShopId } from '../orders/api';
import { useLedgerMode } from '../orders/ledger-mode';
import { CartLines } from './CartLines';
import { CartSummary } from './CartSummary';
import { cartTotals, useCart } from './store';

/** Diler → Savat (docs/13 §4). Rasmiylashtirish — B10. */
export function CartPage() {
  const { t } = useTranslation();
  const session = useSession();
  const cart = useCart();
  const ledger = useLedgerMode();
  const catalog = useQuery(catalogQuery(session, serverShopId(cart.shopId)));
  const items = catalog.data?.items ?? [];
  const totals = cartTotals(cart.lines, items);

  let body;
  if (catalog.isPending) {
    body = (
      <SkeletonGroup className="flex flex-col gap-2">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </SkeletonGroup>
    );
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
  } else if (totals.lines === 0) {
    body = (
      <EmptyState
        icon={<Icon.JuiceCrate aria-hidden />}
        title={t('cart.emptyTitle')}
        description={t('cart.emptyText')}
        action={
          <Link to="/catalog" className={buttonClass('primary')}>
            {t('cart.toCatalog')}
          </Link>
        }
      />
    );
  } else {
    body = (
      <div className="flex flex-col gap-5 md:grid md:grid-cols-[1fr_22rem] md:items-start md:gap-8">
        <CartLines products={items} lines={cart.lines} />
        <CartSummary
          totals={totals}
          minOrderAmount={catalog.data.minOrderAmount}
          className="rounded-lg border border-border bg-surface p-4 shadow-sm md:sticky md:top-6"
        />
      </div>
    );
  }

  return (
    <>
      <PageHeader title={t('cart.title')} />
      <PageBody className="pb-6">
        {cart.editing ? (
          <div
            role="status"
            className="mb-4 flex items-center gap-3 rounded-lg bg-warning-soft p-3 text-sm text-warning"
          >
            <span className="flex-1 font-semibold">
              {t('orders.editing', { number: cart.editing.number })}
            </span>
            {ledger ? (
              <Button size="sm" variant="ghost" onClick={cart.detachEdit}>
                {t('ledger.asNew')}
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={cart.cancelEdit}>
              {t('orders.stopEditing')}
            </Button>
          </div>
        ) : null}
        {body}
      </PageBody>
    </>
  );
}
