import { errorMessage, isApiError, useAuth, useCatalogFormat } from '@barff/core';
import { formatMoney, type PriceList, type PriceListItem } from '@barff/shared';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  PageBody,
  PageHeader,
  ProductArt,
  Select,
  Skeleton,
  SkeletonGroup,
  cn,
  toast,
} from '@barff/ui';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Star } from 'lucide-react';
import { useMemo, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CATALOG_KEY,
  createPriceList,
  patchPriceList,
  priceListItemsQuery,
  priceListsQuery,
  savePriceListItems,
} from '../products/api';

/** Katak kaliti: `<narx turi id>:<mahsulot id>`. */
type Edits = Record<string, string>;
const cellKey = (listId: number, productId: string) => `${String(listId)}:${productId}`;

/** "1 250 000" / "1250000" → 1250000; bo'sh → null; xato → NaN. */
function parsePrice(raw: string): number | null {
  const digits = raw.replace(/[\s\u00a0\u202f]/g, '');
  if (digits === '') return null;
  return /^\d{1,12}$/.test(digits) && Number(digits) > 0 ? Number(digits) : Number.NaN;
}

function NewPriceListDialog({
  open,
  onOpenChange,
  lists,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  lists: readonly PriceList[];
}) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [copyFrom, setCopyFrom] = useState<string>(
    String(lists.find((l) => l.isDefault)?.id ?? ''),
  );
  const [percent, setPercent] = useState('0');
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () =>
      createPriceList(session, {
        name: name.trim(),
        copyFromId: copyFrom ? Number(copyFrom) : null,
        ...(copyFrom && percent ? { percent: Number(percent) } : {}),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CATALOG_KEY });
      toast.success(t('priceLists.created'));
      onOpenChange(false);
    },
    onError: (e) => {
      if (isApiError(e, 'CONFLICT')) setError(t('priceLists.nameTaken'));
      else toast.error(errorMessage(t, e));
    },
  });

  const submit = (e: SyntheticEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError(t('adminProducts.required'));
      return;
    }
    create.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t('priceLists.newTitle')}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Input
          label={t('priceLists.name')}
          value={name}
          maxLength={60}
          required
          error={error}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
        <Select
          label={t('priceLists.copyFrom')}
          value={copyFrom || 'none'}
          onValueChange={(v) => {
            setCopyFrom(v === 'none' ? '' : v);
          }}
          options={[
            { value: 'none', label: t('priceLists.copyNone') },
            ...lists.map((l) => ({ value: String(l.id), label: l.name })),
          ]}
        />
        {copyFrom ? (
          <Input
            type="number"
            inputMode="decimal"
            label={t('priceLists.percent')}
            hint={t('priceLists.percentHint')}
            value={percent}
            min={-90}
            max={500}
            onChange={(e) => {
              setPercent(e.target.value);
            }}
          />
        ) : null}
        <Button type="submit" loading={create.isPending}>
          {t('priceLists.create')}
        </Button>
      </form>
    </Dialog>
  );
}

/**
 * Admin → Narxlar (docs/06 §2, B08): mahsulot × narx turi jadvali, katakni to'g'ridan-to'g'ri
 * tahrirlash va bitta "Saqlash" bilan ommaviy yozish. Direktor (OWNER) — faqat ko'rish.
 */
export function PriceListsPage() {
  const { t } = useTranslation();
  const { session, user } = useAuth();
  const f = useCatalogFormat();
  const qc = useQueryClient();
  const canEdit = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const lists = useQuery(priceListsQuery(session));
  const itemQueries = useQueries({
    queries: (lists.data ?? []).map((l) => priceListItemsQuery(session, l.id)),
  });
  const [edits, setEdits] = useState<Edits>({});
  const [newOpen, setNewOpen] = useState(false);

  const products: PriceListItem[] = itemQueries[0]?.data?.items ?? [];
  const prices = useMemo(() => {
    const m = new Map<string, number | null>();
    for (const q of itemQueries) {
      const d = q.data;
      if (!d) continue;
      for (const it of d.items) m.set(cellKey(d.priceList.id, it.productId), it.packPrice);
    }
    return m;
  }, [itemQueries]);

  const changes = Object.entries(edits).filter(([k, v]) => {
    const parsed = parsePrice(v);
    return !(parsed === (prices.get(k) ?? null));
  });
  const invalid = changes.filter(([, v]) => Number.isNaN(parsePrice(v))).length;

  const save = useMutation({
    mutationFn: async () => {
      const byList = new Map<number, { productId: string; packPrice: number | null }[]>();
      for (const [k, v] of changes) {
        const [listId, productId] = k.split(':') as [string, string];
        const arr = byList.get(Number(listId)) ?? [];
        arr.push({ productId, packPrice: parsePrice(v) });
        byList.set(Number(listId), arr);
      }
      for (const [id, items] of byList) await savePriceListItems(session, id, { items });
    },
    onSuccess: () => {
      setEdits({});
      void qc.invalidateQueries({ queryKey: CATALOG_KEY });
      toast.success(t('priceLists.saved'));
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  const makeDefault = useMutation({
    mutationFn: (id: number) => patchPriceList(session, id, { isDefault: true }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CATALOG_KEY });
      toast.success(t('priceLists.defaultSet'));
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  const pending = lists.isPending || itemQueries.some((q) => q.isPending);
  const failed = lists.isError || itemQueries.some((q) => q.isError);

  let body;
  if (pending) {
    body = (
      <SkeletonGroup className="flex flex-col gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-14" />
        ))}
      </SkeletonGroup>
    );
  } else if (failed) {
    body = (
      <ErrorState
        title={t('priceLists.loadError')}
        onRetry={() => {
          void lists.refetch();
          for (const q of itemQueries) void q.refetch();
        }}
      />
    );
  } else if (products.length === 0) {
    body = (
      <EmptyState
        icon={<Icon.JuiceBottle aria-hidden />}
        title={t('priceLists.emptyTitle')}
        description={t('priceLists.emptyText')}
      />
    );
  } else {
    const ls = lists.data;
    body = (
      <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-sm">
        <table className="w-full min-w-max border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-2 text-left">
              <th
                scope="col"
                className="sticky left-0 z-[1] bg-surface-2 px-3 py-2.5 font-semibold"
              >
                {t('priceLists.product')}
              </th>
              {ls.map((l) => (
                <th key={l.id} scope="col" className="min-w-40 px-3 py-2.5 align-bottom">
                  <div className="flex flex-col gap-1">
                    <span className="flex items-center gap-1.5 font-semibold">
                      {l.isDefault ? (
                        <Star aria-hidden className="size-4 fill-current text-warning" />
                      ) : null}
                      {l.name}
                    </span>
                    <span className="text-xs font-normal text-3">
                      {l.isDefault ? `${t('priceLists.default')} · ` : ''}
                      {t('priceLists.dealers', { count: l.shopCount })}
                    </span>
                    {canEdit && !l.isDefault ? (
                      <button
                        type="button"
                        className="self-start text-xs font-semibold text-primary hover:underline focus-visible:shadow-ring focus-visible:outline-none"
                        onClick={() => {
                          makeDefault.mutate(l.id);
                        }}
                      >
                        {t('priceLists.makeDefault')}
                      </button>
                    ) : null}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const name = f.name(p.name);
              return (
                <tr key={p.productId} className="border-b border-border last:border-0">
                  <th
                    scope="row"
                    className="sticky left-0 z-[1] bg-surface px-3 py-2 text-left font-normal"
                  >
                    <span className="flex items-center gap-2.5">
                      <ProductArt src={p.imageUrl} alt="" flavor={p.flavor} size="sm" />
                      <span className="flex flex-col">
                        <span className={cn('font-semibold', !p.isActive && 'text-3')}>
                          {name}
                          {p.isActive ? '' : ` · ${t('priceLists.inactive')}`}
                        </span>
                        <span className="text-xs text-3">
                          {t('catalog.packInfo', {
                            volume: f.volume(p.volumeMl, p.measureUnit),
                            count: p.packSize,
                          })}
                        </span>
                      </span>
                    </span>
                  </th>
                  {ls.map((l) => {
                    const k = cellKey(l.id, p.productId);
                    const current = prices.get(k) ?? null;
                    const shown = edits[k] ?? (current === null ? '' : formatMoney(current, false));
                    const parsed = parsePrice(shown);
                    const bad = Number.isNaN(parsed);
                    const dirty = k in edits && parsed !== current;
                    return (
                      <td key={l.id} className="px-3 py-2">
                        {canEdit ? (
                          <input
                            inputMode="numeric"
                            aria-label={t('priceLists.cellLabel', { product: name, list: l.name })}
                            aria-invalid={bad || undefined}
                            value={shown}
                            placeholder="—"
                            onChange={(e) => {
                              setEdits((prev) => ({ ...prev, [k]: e.target.value }));
                            }}
                            className={cn(
                              'h-11 w-full rounded-md border bg-surface px-3 text-right text-base tabular-nums',
                              'focus-visible:border-primary focus-visible:shadow-ring focus-visible:outline-none',
                              bad
                                ? 'border-danger'
                                : dirty
                                  ? 'border-primary bg-primary-soft'
                                  : 'border-border',
                            )}
                          />
                        ) : (
                          <span className="block text-right tabular-nums">
                            {current === null ? '—' : formatMoney(current)}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title={t('nav.priceLists')}
        subtitle={canEdit ? t('priceLists.subtitle') : t('priceLists.readOnly')}
        actions={
          canEdit ? (
            <Button
              variant="secondary"
              iconLeft={<Plus aria-hidden />}
              onClick={() => {
                setNewOpen(true);
              }}
            >
              {t('priceLists.add')}
            </Button>
          ) : null
        }
      />
      <PageBody className="flex flex-col gap-4 pb-28">
        {body}
        {canEdit && changes.length > 0 ? (
          <div
            role="region"
            aria-label={t('priceLists.unsaved')}
            className="sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+12px)] z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-bg-elevated p-3 shadow-lg md:bottom-4"
          >
            <span className="font-semibold">
              {t('priceLists.changes', { count: changes.length })}
              {invalid > 0 ? (
                <span className="ml-2 text-danger">
                  · {t('priceLists.invalidCount', { count: invalid })}
                </span>
              ) : null}
            </span>
            <span className="flex gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  setEdits({});
                }}
              >
                {t('priceLists.discard')}
              </Button>
              <Button
                loading={save.isPending}
                disabled={invalid > 0}
                onClick={() => {
                  save.mutate();
                }}
              >
                {t('priceLists.save')}
              </Button>
            </span>
          </div>
        ) : null}
      </PageBody>
      {newOpen ? (
        <NewPriceListDialog open onOpenChange={setNewOpen} lists={lists.data ?? []} />
      ) : null}
    </>
  );
}
