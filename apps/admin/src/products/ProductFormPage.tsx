import { errorMessage, isApiError, useCatalogFormat, useSession } from '@barff/core';
import {
  JUICE_FLAVORS,
  fromBaseAmount,
  productInputSchema,
  toBaseAmount,
  type AdminProduct,
  type AmountUnit,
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
  MoneyInput,
  PageBody,
  PageHeader,
  ProductArt,
  SegmentedControl,
  Select,
  Skeleton,
  SkeletonGroup,
  cn,
  toast,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, ChevronDown, ImagePlus, PackageX, Trash2 } from 'lucide-react';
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

/** Formadagi matn maydonlari (raqamlar ham matn — foydalanuvchi yozayotganda). */
interface Draft {
  nameUz: string;
  amount: string;
  unit: AmountUnit;
  packSize: string;
  imageKey: string;
  // Qo'shimcha
  categorySlug: string;
  flavor: string;
  nameUzCyrl: string;
  nameRu: string;
  packWeightKg: string;
  costPrice: number | null;
  shelfLifeDays: string;
  sku: string;
  barcode: string;
  minLevel: string;
  location: string;
  sort: string;
  isActive: boolean;
}
type Field = keyof Draft | 'packPrice';

function paramId(params: unknown): string | null {
  if (typeof params !== 'object' || params === null || !('id' in params)) return null;
  return typeof params.id === 'string' ? params.id : null;
}

const num = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v));
const decimal = (v: string) => Number(v.trim().replace(',', '.'));

function toDraft(p: AdminProduct | null): Draft {
  const amount = p ? fromBaseAmount(p.volumeMl, p.measureUnit) : { value: '', unit: 'ml' as const };
  return {
    nameUz: p?.name.uz ?? '',
    amount: amount.value,
    unit: amount.unit,
    packSize: num(p?.packSize),
    imageKey: p?.imageKey ?? '',
    categorySlug: p?.categorySlug ?? '',
    flavor: p?.flavor ?? '',
    nameUzCyrl: p?.name.uzCyrl ?? '',
    nameRu: p?.name.ru ?? '',
    packWeightKg: p?.packWeightG == null ? '' : String(p.packWeightG / 1000).replace('.', ','),
    costPrice: p?.costPrice ?? null,
    shelfLifeDays: num(p?.shelfLifeDays),
    sku: p?.sku ?? '',
    barcode: p?.barcode ?? '',
    minLevel: num(p?.stock.minLevel ?? 0),
    location: p?.stock.location ?? '',
    sort: num(p?.sort ?? 0),
    isActive: p?.isActive ?? true,
  };
}

/** Qoralama → API tanasi. Bo'sh ixtiyoriy maydonlarni server o'zi to'ldiradi (B30). */
function toBody(d: Draft, packPrice: number | null, product: AdminProduct | null) {
  const base = toBaseAmount(d.amount, d.unit);
  const weight = d.packWeightKg.trim() === '' ? null : Math.round(decimal(d.packWeightKg) * 1000);
  const intOr = (v: string, empty: number | null) => (v.trim() === '' ? empty : Number(v));
  const body: Record<string, unknown> = {
    nameUz: d.nameUz,
    volumeMl: base?.amount ?? Number.NaN,
    measureUnit: base?.measureUnit ?? 'ml',
    packSize: intOr(d.packSize, Number.NaN),
    imageKey: d.imageKey,
    categorySlug: d.categorySlug,
    flavor: d.flavor,
    nameUzCyrl: d.nameUzCyrl,
    nameRu: d.nameRu,
    packWeightG: weight,
    costPrice: d.costPrice,
    shelfLifeDays: intOr(d.shelfLifeDays, null),
    sku: d.sku,
    barcode: d.barcode,
    minLevel: intOr(d.minLevel, 0),
    location: d.location,
    sort: intOr(d.sort, 0),
    isActive: d.isActive,
  };
  // Narx: yangi mahsulotda bo'sh bo'lsa yuborilmaydi; tahrirda tozalansa — olib tashlanadi.
  if (packPrice !== null) body.packPrice = packPrice;
  else if (product?.defaultPackPrice != null) body.packPrice = null;
  return productInputSchema.safeParse(body);
}

const UNITS: readonly AmountUnit[] = ['ml', 'l', 'g', 'kg'];

function ProductForm({ product }: { product: AdminProduct | null }) {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const f = useCatalogFormat();
  const categories = useQuery(categoriesQuery(session));
  const [draft, setDraft] = useState<Draft>(() => toDraft(product));
  const [packPrice, setPackPrice] = useState<number | null>(product?.defaultPackPrice ?? null);
  const [unitPrice, setUnitPrice] = useState<number | null>(() =>
    product?.defaultPackPrice != null && product.packSize > 0
      ? Math.round(product.defaultPackPrice / product.packSize)
      : null,
  );
  // Qaysi narx qo'lda kiritildi — blokdagi dona o'zgarsa ikkinchisi qayta hisoblanadi.
  const [priceFrom, setPriceFrom] = useState<'pack' | 'unit'>('pack');
  const [imageUrl, setImageUrl] = useState(product?.imageUrl ?? '');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [uploading, setUploading] = useState(false);
  const fileId = useId();

  const packSizeNum = Number(draft.packSize);
  const validPack = Number.isInteger(packSizeNum) && packSizeNum > 0;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const text = (k: { [K in keyof Draft]: Draft[K] extends string ? K : never }[keyof Draft]) => ({
    value: draft[k],
    onChange: (e: { target: { value: string } }) => {
      set(k, e.target.value);
    },
    error: errors[k],
  });

  const onPackPrice = (v: number | null) => {
    setPriceFrom('pack');
    setPackPrice(v);
    setUnitPrice(v !== null && validPack ? Math.round(v / packSizeNum) : null);
    setErrors((e) => ({ ...e, packPrice: undefined }));
  };
  const onUnitPrice = (v: number | null) => {
    setPriceFrom('unit');
    setUnitPrice(v);
    setPackPrice(v !== null && validPack ? v * packSizeNum : null);
    setErrors((e) => ({ ...e, packPrice: undefined }));
  };
  const onPackSize = (v: string) => {
    set('packSize', v);
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) return;
    if (priceFrom === 'unit' && unitPrice !== null) setPackPrice(unitPrice * n);
    else if (packPrice !== null) setUnitPrice(Math.round(packPrice / n));
  };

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
        setErrors({ sku: t('adminProducts.skuTaken') });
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
      set('imageKey', saved.key);
      setImageUrl(saved.url);
    } catch (e) {
      toast.error(`${t('adminProducts.photoError')}: ${errorMessage(t, e)}`);
    } finally {
      setUploading(false);
    }
  };

  const submit = (e: SyntheticEvent) => {
    e.preventDefault();
    const parsed = toBody(draft, packPrice, product);
    if (!parsed.success) {
      const next: Partial<Record<Field, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        const k: Field | undefined =
          key === 'volumeMl' || key === 'measureUnit'
            ? 'amount'
            : key === 'packWeightG'
              ? 'packWeightKg'
              : typeof key === 'string' && (key in draft || key === 'packPrice')
                ? (key as Field)
                : undefined;
        if (k && !next[k]) {
          const empty = k in draft && draft[k as keyof Draft] === '';
          next[k] =
            k === 'imageKey'
              ? t('adminProducts.photoRequired')
              : empty
                ? t('adminProducts.required')
                : t('adminProducts.invalid');
        }
      }
      setErrors(next);
      // Xato "Qo'shimcha" ichida bo'lsa — ochib ko'rsatamiz.
      const main: readonly Field[] = ['nameUz', 'amount', 'packSize', 'imageKey', 'packPrice'];
      if (Object.keys(next).some((k) => !main.includes(k as Field))) setMore(true);
      toast.error(t('adminProducts.invalid'));
      return;
    }
    save.mutate(parsed.data);
  };

  const [more, setMore] = useState(false);
  const optional = ` (${t('adminProducts.optional')})`;

  return (
    <form noValidate onSubmit={submit} className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <Card padding="lg" className="flex flex-col gap-5">
        {/* 1. Rasm */}
        <div className="flex flex-col gap-2">
          <label
            htmlFor={fileId}
            aria-label={imageUrl ? t('adminProducts.photoChange') : t('adminProducts.photoChoose')}
            className={cn(
              'relative grid h-48 cursor-pointer place-items-center overflow-hidden rounded-lg border-2 border-dashed bg-surface-2 focus-within:shadow-ring',
              errors.imageKey ? 'border-danger' : 'border-border-strong hover:border-primary',
            )}
          >
            {imageUrl ? (
              <ProductArt
                src={imageUrl}
                alt={draft.nameUz}
                flavor={draft.flavor || 'multifrukt'}
                size="lg"
                className="!h-44"
              />
            ) : (
              <span className="flex flex-col items-center gap-2 text-2">
                <span className="grid size-14 place-items-center rounded-full bg-primary-soft text-primary">
                  <ImagePlus aria-hidden className="size-7" />
                </span>
                <span className="font-semibold text-1">
                  {uploading ? t('adminProducts.photoUploading') : t('adminProducts.photoChoose')}
                </span>
              </span>
            )}
            {imageUrl ? (
              <span className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold shadow-md">
                <ImagePlus aria-hidden className="size-4" />
                {uploading ? t('adminProducts.photoUploading') : t('adminProducts.photoChange')}
              </span>
            ) : null}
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
          {errors.imageKey ? <p className="text-sm text-danger">{errors.imageKey}</p> : null}
        </div>

        {/* 2. Nomi */}
        <Input
          label={t('adminProducts.name')}
          placeholder={t('adminProducts.namePlaceholder')}
          required
          maxLength={120}
          {...text('nameUz')}
        />

        {/* 3. Hajmi yoki og'irligi + birlik */}
        <div className="flex flex-col gap-2">
          <Input
            label={t('adminProducts.amount')}
            placeholder="1"
            required
            inputMode="decimal"
            {...text('amount')}
          />
          <SegmentedControl
            aria-label={t('adminProducts.unit')}
            items={[
              { value: 'ml', label: t('adminProducts.units.ml') },
              { value: 'l', label: t('adminProducts.units.l') },
              { value: 'g', label: t('adminProducts.units.g') },
              { value: 'kg', label: t('adminProducts.units.kg') },
            ]}
            value={draft.unit}
            onValueChange={(v) => {
              const u = UNITS.find((x) => x === v);
              if (u) set('unit', u);
            }}
            fullWidth
          />
        </div>

        {/* 4. Blokda nechta dona */}
        <Input
          label={t('adminProducts.packSizeSimple')}
          placeholder="12"
          required
          type="number"
          inputMode="numeric"
          value={draft.packSize}
          onChange={(e) => {
            onPackSize(e.target.value);
          }}
          error={errors.packSize}
        />

        {/* 5. Narx: blok ↔ dona */}
        <div className="grid gap-4 sm:grid-cols-2">
          <MoneyInput
            label={t('adminProducts.packPrice')}
            value={packPrice}
            onValueChange={onPackPrice}
            error={errors.packPrice}
          />
          <MoneyInput
            label={t('adminProducts.unitPrice')}
            value={unitPrice}
            onValueChange={onUnitPrice}
            disabled={!validPack}
            hint={validPack ? undefined : t('adminProducts.unitPriceHint')}
          />
        </div>
      </Card>

      {/* Qo'shimcha — ixtiyoriy, odatda yopiq */}
      <Card padding="none">
        <button
          type="button"
          aria-expanded={more}
          onClick={() => {
            setMore((v) => !v);
          }}
          className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg px-5 text-left font-semibold focus-visible:shadow-ring focus-visible:outline-none"
        >
          <span className="flex flex-col">
            {t('adminProducts.more')}
            <span className="text-sm font-normal text-3">{t('adminProducts.moreHint')}</span>
          </span>
          <ChevronDown
            aria-hidden
            className={cn('size-5 shrink-0 text-3 transition-transform', more && 'rotate-180')}
          />
        </button>
        {more ? (
          <div className="grid gap-4 border-t border-border p-5 sm:grid-cols-2">
            <Select
              label={t('adminProducts.category')}
              placeholder={t('adminProducts.auto')}
              value={draft.categorySlug || undefined}
              onValueChange={(v) => {
                set('categorySlug', v);
              }}
              error={errors.categorySlug}
              options={(categories.data ?? []).map((c) => ({
                value: c.slug,
                label: f.lang === 'ru' ? c.name.ru : c.name.uz,
              }))}
            />
            <Select
              label={t('adminProducts.flavor')}
              placeholder={t('adminProducts.auto')}
              value={draft.flavor || undefined}
              onValueChange={(v) => {
                set('flavor', v);
              }}
              error={errors.flavor}
              options={JUICE_FLAVORS.map((fl) => ({ value: fl, label: f.flavor(fl) }))}
            />
            <Input
              label={t('adminProducts.nameUzCyrl') + optional}
              placeholder={t('adminProducts.auto')}
              maxLength={120}
              {...text('nameUzCyrl')}
            />
            <Input
              label={t('adminProducts.nameRu') + optional}
              placeholder={t('adminProducts.auto')}
              maxLength={120}
              {...text('nameRu')}
            />
            <Input
              label={t('adminProducts.packWeightKg') + optional}
              inputMode="decimal"
              {...text('packWeightKg')}
            />
            <MoneyInput
              label={t('adminProducts.costPrice') + optional}
              hint={t('adminProducts.costPriceHint')}
              value={draft.costPrice}
              onValueChange={(v) => {
                set('costPrice', v);
              }}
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
              label={t('adminProducts.minLevel')}
              {...text('minLevel')}
            />
            <Input label={t('adminProducts.sku') + optional} maxLength={40} {...text('sku')} />
            <Input
              label={t('adminProducts.barcode') + optional}
              inputMode="numeric"
              maxLength={32}
              {...text('barcode')}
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
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 sm:col-span-2">
              <span className="font-semibold">{t('adminProducts.isActive')}</span>
              <input
                type="checkbox"
                checked={draft.isActive}
                onChange={(e) => {
                  set('isActive', e.target.checked);
                }}
                className="size-6 accent-(--primary)"
              />
            </label>
          </div>
        ) : null}
      </Card>

      <div className="flex flex-col gap-3">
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
              <Button variant="ghost" fullWidth iconLeft={<Trash2 aria-hidden />}>
                {t('adminProducts.delete')}
              </Button>
            }
          />
        ) : null}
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
      <SkeletonGroup className="mx-auto grid w-full max-w-2xl gap-5">
        <Skeleton className="h-[36rem]" />
        <Skeleton className="h-14" />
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
