import { useCatalogFormat, useSession } from '@barff/core';
import type { AdminProduct } from '@barff/shared';
import {
  DataTable,
  Icon,
  Money,
  PageBody,
  PageHeader,
  ProductArt,
  SegmentedControl,
  buttonClass,
  cn,
  type ColumnDef,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminProductsQuery, categoriesQuery } from './api';

type StatusFilter = 'all' | 'active' | 'inactive';

const DOT: Record<AdminProduct['availability'], string> = {
  IN_STOCK: 'bg-success',
  LOW: 'bg-warning',
  OUT: 'bg-danger',
};

function StatusPill({ active, label }: { active: boolean; label: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold',
        active ? 'bg-primary-soft text-primary' : 'bg-surface-2 text-3',
      )}
    >
      {label}
    </span>
  );
}

/** Admin → Mahsulotlar (docs/06 §2): jadval, holat filtri, qo'shish/tahrirlash. */
export function ProductsPage() {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const f = useCatalogFormat();
  const products = useQuery(adminProductsQuery(session));
  const categories = useQuery(categoriesQuery(session));
  const [status, setStatus] = useState<StatusFilter>('all');

  const categoryName = useMemo(() => {
    const map = new Map((categories.data ?? []).map((c) => [c.slug, c.name]));
    return (slug: string) => {
      const name = map.get(slug);
      if (!name) return slug;
      return f.lang === 'ru' ? name.ru : name.uz;
    };
  }, [categories.data, f.lang]);

  const rows = useMemo(() => {
    const items = products.data?.items ?? [];
    if (status === 'all') return items;
    return items.filter((p) => p.isActive === (status === 'active'));
  }, [products.data, status]);

  const columns = useMemo<ColumnDef<AdminProduct>[]>(
    () => [
      {
        id: 'product',
        accessorFn: (p) => `${p.name.uz} ${p.name.uzCyrl} ${p.name.ru} ${p.slug} ${p.sku ?? ''}`,
        header: t('adminProducts.colProduct'),
        meta: { label: t('adminProducts.colProduct') },
        enableHiding: false,
        sortingFn: (a, b) => f.name(a.original.name).localeCompare(f.name(b.original.name)),
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="flex min-w-56 items-center gap-3 py-1.5">
              <ProductArt
                src={p.imageUrl}
                alt=""
                flavor={p.flavor}
                size="sm"
                className="size-11 shrink-0"
              />
              <div className="min-w-0">
                <div className="truncate font-semibold text-1">{f.name(p.name)}</div>
                <div className="truncate text-xs text-3">
                  {p.sku ?? p.slug}
                  {p.isMock ? ` · ${t('adminProducts.mock')}` : ''}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        id: 'category',
        accessorFn: (p) => categoryName(p.categorySlug),
        header: t('adminProducts.colCategory'),
        meta: { label: t('adminProducts.colCategory') },
      },
      {
        id: 'pack',
        accessorFn: (p) => p.volumeMl * 1000 + p.packSize,
        header: t('adminProducts.colPack'),
        meta: { label: t('adminProducts.colPack') },
        enableGlobalFilter: false,
        cell: ({ row }) => (
          <span className="whitespace-nowrap">
            {t('catalog.packInfo', {
              volume: f.volume(row.original.volumeMl, row.original.measureUnit),
              count: row.original.packSize,
            })}
          </span>
        ),
      },
      {
        id: 'price',
        accessorFn: (p) => p.defaultPackPrice ?? -1,
        header: t('adminProducts.colPrice'),
        meta: { label: t('adminProducts.colPrice'), align: 'right' },
        enableGlobalFilter: false,
        cell: ({ row }) =>
          row.original.defaultPackPrice === null ? (
            <span className="text-3">{t('adminProducts.noPrice')}</span>
          ) : (
            <Money value={row.original.defaultPackPrice} className="font-semibold" />
          ),
      },
      {
        id: 'stock',
        accessorFn: (p) => p.stock.available,
        header: t('adminProducts.colStock'),
        meta: { label: t('adminProducts.colStock'), align: 'right' },
        enableGlobalFilter: false,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span aria-hidden className={cn('size-2 rounded-full', DOT[p.availability])} />
              <span className="sr-only">{t(`availability.${p.availability}`)}:</span>
              {t('adminProducts.stockValue', {
                available: f.units(p.stock.available, p.packSize),
                onHand: f.units(p.stock.onHand, p.packSize),
              })}
            </span>
          );
        },
      },
      {
        id: 'status',
        accessorFn: (p) => (p.isActive ? 1 : 0),
        header: t('adminProducts.colStatus'),
        meta: { label: t('adminProducts.colStatus') },
        enableGlobalFilter: false,
        cell: ({ row }) => (
          <StatusPill
            active={row.original.isActive}
            label={row.original.isActive ? t('adminProducts.active') : t('adminProducts.inactive')}
          />
        ),
      },
    ],
    [t, f, categoryName],
  );

  const open = (p: AdminProduct) => {
    void navigate({ to: '/products/$id', params: { id: p.id } });
  };

  const total = products.data?.items.length ?? 0;

  return (
    <>
      <PageHeader
        title={t('nav.products')}
        actions={
          <Link to="/products/new" className={buttonClass('primary', 'md')}>
            <Plus aria-hidden className="size-5" />
            <span className="max-sm:sr-only">{t('adminProducts.add')}</span>
          </Link>
        }
      />
      <PageBody>
        <DataTable
          data={rows}
          columns={columns}
          getRowId={(p) => p.id}
          onRowClick={open}
          loading={products.isPending}
          error={products.isError}
          onRetry={() => void products.refetch()}
          searchPlaceholder={t('adminProducts.search')}
          emptyIcon={<Icon.JuiceBottle aria-hidden />}
          emptyTitle={t('adminProducts.emptyTitle')}
          emptyDescription={
            total > 0 ? t('adminProducts.emptyFilteredText') : t('adminProducts.emptyText')
          }
          toolbar={
            <SegmentedControl
              aria-label={t('adminProducts.colStatus')}
              value={status}
              onValueChange={(v) => {
                if (v === 'all' || v === 'active' || v === 'inactive') setStatus(v);
              }}
              items={[
                { value: 'all', label: t('adminProducts.statusAll') },
                { value: 'active', label: t('adminProducts.statusActive') },
                { value: 'inactive', label: t('adminProducts.statusInactive') },
              ]}
            />
          }
          renderCard={(p) => (
            <div className="flex items-center gap-3">
              <ProductArt
                src={p.imageUrl}
                alt=""
                flavor={p.flavor}
                size="sm"
                className="shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">{f.name(p.name)}</span>
                  {p.isActive ? null : (
                    <StatusPill active={false} label={t('adminProducts.inactive')} />
                  )}
                </div>
                <div className="truncate text-xs text-3">
                  {t('catalog.packInfo', {
                    volume: f.volume(p.volumeMl, p.measureUnit),
                    count: p.packSize,
                  })}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-sm">
                  {p.defaultPackPrice === null ? (
                    <span className="text-3">{t('adminProducts.noPrice')}</span>
                  ) : (
                    <Money value={p.defaultPackPrice} className="font-semibold" />
                  )}
                  <span className="inline-flex items-center gap-1.5 text-2">
                    <span aria-hidden className={cn('size-2 rounded-full', DOT[p.availability])} />
                    {t('adminProducts.stockValue', {
                      available: f.units(p.stock.available, p.packSize),
                      onHand: f.units(p.stock.onHand, p.packSize),
                    })}
                  </span>
                </div>
              </div>
            </div>
          )}
        />
      </PageBody>
    </>
  );
}
