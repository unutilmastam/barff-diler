import { errorMessage, isApiError, useCatalogFormat, useSession } from '@barff/core';
import {
  JUICE_FLAVORS,
  productInputSchema,
  type AdminProduct,
  type ProductInput,
} from '@barff/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  PageBody,
  PageHeader,
  ProductArt,
  Select,
  Skeleton,
  SkeletonGroup,
  toast,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, ImagePlus, PackageX, Trash2 } from 'lucide-react';
import { useId, useState, type ReactNode, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CATALOG_KEY,
  adminProductQuery,
  categoriesQuery,
  createProduct,
  deleteProduct,
  updateProduct,
  uploadProductImage,
} from './api';

type Draft = Record<keyof ProductInput, string | boolean>;

function paramId(params: unknown): string | null {
  if (typeof params !== 'object' || params === null || !('id' in params)) return null;
  return typeof params.id === 'string' ? params.id : null;
}

function toDraft(p: AdminProduct | null): Draft {
  const n = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v));
  return {
    slug: p?.slug ?? '',
    categorySlug: p?.categorySlug ?? '',
    nameUz: p?.name.uz ?? '',
    nameUzCyrl: p?.name.uzCyrl ?? '',
    nameRu: p?.name.ru ?? '',
    flavor: p?.flavor ?? '',
    volumeMl: n(p?.volumeMl),
    packSize: n(p?.packSize),
    packWeightG: n(p?.packWeightG),
    costPrice: n(p?.costPrice),
    shelfLifeDays: n(p?.shelfLifeDays),
    sku: p?.sku ?? '',
    barcode: p?.barcode ?? '',
    imageKey: p?.imageKey ?? '',
    isActive: p?.isActive ?? true,
    sort: n(p?.sort ?? 0),
    minLevel: n(p?.stock.minLevel ?? 0),
    location: p?.stock.location ?? '',
  };
}

const NUMERIC = ['volumeMl', 'packSize', 'sort', 'minLevel'] as const;
const NULLABLE_NUMERIC = ['packWeightG', 'shelfLifeDays', 'costPrice'] as const;

/** Qoralama → API tanasi (Zod bilan tekshiriladi). Xato bo'lsa — maydon → xabar. */
function parseDraft(d: Draft) {
  const raw: Record<string, unknown> = { ...d };
  for (const k of NUMERIC) raw[k] = d[k] === '' ? Number.NaN : Number(d[k]);
  for (const k of NULLABLE_NUMERIC) raw[k] = d[k] === '' ? null : Number(d[k]);
  return productInputSchema.safeParse(raw);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card padding="lg" className="flex flex-col gap-4">
      <h2 className="font-heading text-lg font-bold">{title}</h2>
      {children}
    </Card>
  );
}

function ProductForm({ product }: { product: AdminProduct | null }) {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const f = useCatalogFormat();
  const categories = useQuery(categoriesQuery(session));
  const [draft, setDraft] = useState<Draft>(() => toDraft(product));
  const [imageUrl, setImageUrl] = useState(product?.imageUrl ?? '');
  const [errors, setErrors] = useState<Partial<Record<keyof ProductInput, string>>>({});
  const [uploading, setUploading] = useState(false);
  const fileId = useId();

  const set = (k: keyof ProductInput) => (v: string | boolean) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const text = (k: keyof ProductInput) => ({
    value: String(draft[k]),
    onChange: (e: { target: { value: string } }) => {
      set(k)(e.target.value);
    },
    error: errors[k],
  });

  const save = useMutation({
    mutationFn: (body: ProductInput) =>
      product ? updateProduct(session, product.id, body) : createProduct(session, body),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: CATALOG_KEY });
      toast.success(product ? t('adminProducts.saved') : t('adminProducts.created'));
      if (!product) void navigate({ to: '/products/$id', params: { id: saved.id } });
    },
    onError: (e) => {
      if (isApiError(e, 'CONFLICT')) {
        const d: unknown = e.details;
        const field = typeof d === 'object' && d !== null && 'field' in d ? d.field : 'slug';
        setErrors(
          field === 'sku'
            ? { sku: t('adminProducts.skuTaken') }
            : { slug: t('adminProducts.slugTaken') },
        );
        return;
      }
      toast.error(errorMessage(t, e));
    },
  });

  const remove = async () => {
    if (!product) return;
    try {
      await deleteProduct(session, product.id);
      void qc.invalidateQueries({ queryKey: CATALOG_KEY });
      toast.success(t('adminProducts.deleted'));
      void navigate({ to: '/products' });
    } catch (e) {
      toast.error(errorMessage(t, e));
      throw e;
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const saved = await uploadProductImage(session, file);
      set('imageKey')(saved.key);
      setImageUrl(saved.url);
    } catch (e) {
      toast.error(`${t('adminProducts.photoError')}: ${errorMessage(t, e)}`);
    } finally {
      setUploading(false);
    }
  };

  const submit = (e: SyntheticEvent) => {
    e.preventDefault();
    const parsed = parseDraft(draft);
    if (!parsed.success) {
      const next: Partial<Record<keyof ProductInput, string>> = {};
      for (const issue of parsed.error.issues) {
        const k = issue.path[0] as keyof ProductInput | undefined;
        if (k && !next[k]) {
          next[k] =
            k === 'imageKey'
              ? t('adminProducts.photoRequired')
              : issue.code === 'too_small' && draft[k] === ''
                ? t('adminProducts.required')
                : t('adminProducts.invalid');
        }
      }
      setErrors(next);
      toast.error(t('adminProducts.invalid'));
      return;
    }
    save.mutate(parsed.data);
  };

  const optional = ` (${t('adminProducts.optional')})`;

  return (
    <form
      noValidate
      onSubmit={submit}
      className="grid gap-5 lg:grid-cols-[1fr_20rem] lg:items-start"
    >
      <div className="flex flex-col gap-5">
        <Section title={t('adminProducts.sectionMain')}>
          <Input label={t('adminProducts.nameUz')} required maxLength={120} {...text('nameUz')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t('adminProducts.nameUzCyrl')}
              required
              maxLength={120}
              {...text('nameUzCyrl')}
            />
            <Input label={t('adminProducts.nameRu')} required maxLength={120} {...text('nameRu')} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label={t('adminProducts.category')}
              required
              placeholder={t('adminProducts.choose')}
              value={String(draft.categorySlug) || undefined}
              onValueChange={set('categorySlug')}
              error={errors.categorySlug}
              options={(categories.data ?? []).map((c) => ({
                value: c.slug,
                label: f.lang === 'ru' ? c.name.ru : c.name.uz,
              }))}
            />
            <Select
              label={t('adminProducts.flavor')}
              required
              placeholder={t('adminProducts.choose')}
              value={String(draft.flavor) || undefined}
              onValueChange={set('flavor')}
              error={errors.flavor}
              options={JUICE_FLAVORS.map((fl) => ({ value: fl, label: f.flavor(fl) }))}
            />
          </div>
          <Input
            label={t('adminProducts.slug')}
            hint={t('adminProducts.slugHint')}
            required
            autoCapitalize="none"
            spellCheck={false}
            maxLength={80}
            {...text('slug')}
          />
        </Section>

        <Section title={t('adminProducts.sectionPack')}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              type="number"
              inputMode="numeric"
              label={t('adminProducts.volumeMl')}
              required
              {...text('volumeMl')}
            />
            <Input
              type="number"
              inputMode="numeric"
              label={t('adminProducts.packSize')}
              required
              {...text('packSize')}
            />
            <Input
              type="number"
              inputMode="numeric"
              label={t('adminProducts.packWeightG') + optional}
              {...text('packWeightG')}
            />
            <Input
              type="number"
              inputMode="numeric"
              label={t('adminProducts.shelfLifeDays') + optional}
              {...text('shelfLifeDays')}
            />
            <Input
              type="number"
              inputMode="numeric"
              label={t('adminProducts.costPrice') + optional}
              hint={t('adminProducts.costPriceHint')}
              {...text('costPrice')}
            />
            <Input label={t('adminProducts.sku') + optional} maxLength={40} {...text('sku')} />
            <Input
              label={t('adminProducts.barcode') + optional}
              inputMode="numeric"
              maxLength={32}
              {...text('barcode')}
            />
          </div>
          <p className="text-sm text-3">{t('adminProducts.priceNote')}</p>
        </Section>

        <Section title={t('adminProducts.sectionStock')}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              type="number"
              inputMode="numeric"
              label={t('adminProducts.minLevel')}
              {...text('minLevel')}
            />
            <Input
              label={t('adminProducts.location') + optional}
              maxLength={20}
              {...text('location')}
            />
            <Input
              type="number"
              inputMode="numeric"
              label={t('adminProducts.sort')}
              {...text('sort')}
            />
          </div>
          <p className="text-sm text-3">{t('adminProducts.stockNote')}</p>
        </Section>
      </div>

      <div className="flex flex-col gap-5 lg:sticky lg:top-6">
        <Card padding="lg" className="flex flex-col gap-3">
          <h2 className="font-heading text-lg font-bold">{t('adminProducts.photo')}</h2>
          {imageUrl ? (
            <ProductArt
              src={imageUrl}
              alt={String(draft.nameUz)}
              flavor={String(draft.flavor)}
              size="lg"
              className="!h-56"
            />
          ) : (
            <div className="grid h-40 place-items-center rounded-lg border border-dashed border-border-strong text-3">
              <ImagePlus aria-hidden className="size-10" />
            </div>
          )}
          <label
            htmlFor={fileId}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border border-border-strong bg-surface px-4 font-semibold shadow-xs hover:bg-surface-2 focus-within:shadow-ring"
          >
            <ImagePlus aria-hidden className="size-5" />
            {uploading
              ? t('adminProducts.photoUploading')
              : imageUrl
                ? t('adminProducts.photoChange')
                : t('adminProducts.photoChoose')}
            <input
              id={fileId}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={uploading}
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          <p className={errors.imageKey ? 'text-sm text-danger' : 'text-sm text-3'}>
            {errors.imageKey ?? t('adminProducts.photoHint')}
          </p>
        </Card>

        <Card padding="lg" className="flex flex-col gap-3">
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
            <span className="font-semibold">{t('adminProducts.isActive')}</span>
            <input
              type="checkbox"
              checked={draft.isActive === true}
              onChange={(e) => {
                set('isActive')(e.target.checked);
              }}
              className="size-6 accent-(--primary)"
            />
          </label>
          <Button type="submit" size="lg" fullWidth loading={save.isPending} disabled={uploading}>
            {t('priceLists.save')}
          </Button>
          {product ? (
            <ConfirmDialog
              title={t('adminProducts.deleteTitle', { name: product.name.uz })}
              description={t('adminProducts.deleteText')}
              confirmLabel={t('adminProducts.delete')}
              tone="danger"
              onConfirm={remove}
              trigger={
                <Button variant="danger" fullWidth iconLeft={<Trash2 aria-hidden />}>
                  {t('adminProducts.delete')}
                </Button>
              }
            />
          ) : null}
        </Card>
      </div>
    </form>
  );
}

/** Admin → Mahsulotlar → yangi / tahrirlash (docs/06 §2). Narxlar — "Narxlar" bo'limida. */
export function ProductFormPage() {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const params: unknown = useParams({ strict: false });
  const id = paramId(params);
  const isNew = id === null || id === 'new';
  const product = useQuery({ ...adminProductQuery(session, id ?? ''), enabled: !isNew });

  const back = (
    <IconButton
      variant="ghost"
      label={t('common.back')}
      icon={<ArrowLeft aria-hidden className="size-5" />}
      onClick={() => void navigate({ to: '/products' })}
    />
  );

  let body: ReactNode;
  if (isNew) body = <ProductForm product={null} />;
  else if (product.isPending)
    body = (
      <SkeletonGroup className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <Skeleton className="h-96" />
        <Skeleton className="h-72" />
      </SkeletonGroup>
    );
  else if (product.isError)
    body = isApiError(product.error, 'NOT_FOUND') ? (
      <EmptyState
        icon={<PackageX aria-hidden />}
        title={t('product.notFoundTitle')}
        action={
          <Link to="/products" className="font-semibold text-primary">
            {t('nav.products')}
          </Link>
        }
      />
    ) : (
      <ErrorState
        title={t('adminProducts.loadError')}
        onRetry={() => void product.refetch()}
        retrying={product.isFetching}
      />
    );
  else body = <ProductForm key={product.data.updatedAt} product={product.data} />;

  return (
    <>
      <PageHeader
        title={isNew ? t('adminProducts.newTitle') : t('adminProducts.editTitle')}
        leading={back}
      />
      <PageBody className="pb-10">{body}</PageBody>
    </>
  );
}
