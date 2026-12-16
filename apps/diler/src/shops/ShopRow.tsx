import { formatTashkentDate } from '@barff/core';
import { formatDistance, type Shop } from '@barff/shared';
import { Icon, Money, cn } from '@barff/ui';
import { Link } from '@tanstack/react-router';
import { ChevronRight, MapPin } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Qarz badge'i (docs/13 §5.1: "qarz badge (bo'lsa)"). */
export function DebtBadge({ debt, className }: { debt: number; className?: string }) {
  const { t } = useTranslation();
  if (debt <= 0) return null;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger',
        className,
      )}
    >
      {t('shops.debt')}: <Money value={debt} short suffix={false} />
    </span>
  );
}

export function ShopAvatar({
  shop,
  className,
}: {
  shop: Pick<Shop, 'photoUrl' | 'name'>;
  className?: string;
}) {
  return shop.photoUrl ? (
    <img
      src={shop.photoUrl}
      alt=""
      loading="lazy"
      decoding="async"
      className={cn('size-12 shrink-0 rounded-md bg-surface-2 object-cover', className)}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        'flex size-12 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary [&_svg]:size-6',
        className,
      )}
    >
      <Icon.DealerShop />
    </span>
  );
}

/** B67: ism-familiyadan 2 harf ("Akmal Karimov" → "AK"). */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');
}

/**
 * B67: magazin egasining dumaloq surati. Surat bo'lmasa — magazin rasmi,
 * u ham bo'lmasa — egasining bosh harflari.
 */
export function OwnerAvatar({
  shop,
  className,
}: {
  shop: Pick<Shop, 'ownerPhotoUrl' | 'photoUrl' | 'ownerFullName'>;
  className?: string;
}) {
  const src = shop.ownerPhotoUrl ?? shop.photoUrl;
  return src ? (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      className={cn(
        'size-12 shrink-0 rounded-full bg-surface-2 object-cover ring-2 ring-primary-ring ring-offset-2 ring-offset-surface',
        className,
      )}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        'flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft font-semibold text-primary ring-2 ring-primary-ring ring-offset-2 ring-offset-surface',
        className,
      )}
    >
      {initials(shop.ownerFullName) || <Icon.DealerShop className="size-6" />}
    </span>
  );
}

/** Ro'yxat qatori: nom, egasi, manzil (1 qator), masofa, qarz badge (docs/13 §5.1 A). */
export function ShopRow({ shop }: { shop: Shop }) {
  const { t } = useTranslation();
  return (
    <Link
      to="/shops/$id"
      params={{ id: shop.id }}
      className="flex min-h-16 items-center gap-3 rounded-lg border border-border bg-surface p-3 transition-colors duration-(--dur) hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
    >
      <ShopAvatar shop={shop} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-2">
          <span className="truncate font-semibold">{shop.name}</span>
          {shop.isMine ? (
            <span className="shrink-0 rounded-full bg-primary-soft px-1.5 text-xs font-semibold text-primary">
              {t('shops.mineBadge')}
            </span>
          ) : null}
        </span>
        <span className="truncate text-sm text-2">{shop.ownerFullName}</span>
        <span className="flex items-center gap-1 truncate text-xs text-3">
          <MapPin aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">{shop.addressText}</span>
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-3">
          {shop.distanceM === null ? null : (
            <span className="font-semibold text-fg-2 tabular-nums">
              {formatDistance(shop.distanceM)}
            </span>
          )}
          <span>
            {shop.lastOrderAt
              ? t('shops.lastOrder', { date: formatTashkentDate(shop.lastOrderAt) })
              : t('shops.noOrders')}
          </span>
          <DebtBadge debt={shop.debt} />
        </span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-3" />
    </Link>
  );
}
