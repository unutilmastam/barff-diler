import { errorMessage, useAuth, useSession } from '@barff/core';
import { Role, discountRuleSchema, type AdminProduct, type DiscountRule } from '@barff/shared';
import { Button, Card, ErrorState, IconButton, Input, Skeleton, Switch, toast } from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Percent, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminProductsQuery } from '../products/api';

const KEY = ['admin', 'settings', 'discount'];

/**
 * B76: Tizim sozlamalari → Chegirma. Yoqilsa: (1) har mahsulotga alohida foiz,
 * (2) "N blokdan oshsa X%" pog'onalari (butun buyurtma bloklari bo'yicha).
 */
export function DiscountCard() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) =>
      session.request('/admin/settings/discount', discountRuleSchema, { signal }),
  });
  const products = useQuery(adminProductsQuery(session));

  if (q.isPending || products.isPending) return <Skeleton className="h-48" />;
  if (q.isError || products.isError) {
    const err = q.error ?? products.error;
    return (
      <ErrorState
        title={t('adminSettings.loadError')}
        description={errorMessage(t, err)}
        retryLabel={t('common.retry')}
        retrying={q.isFetching || products.isFetching}
        onRetry={() => {
          void q.refetch();
          void products.refetch();
        }}
      />
    );
  }
  return (
    <DiscountForm
      key={JSON.stringify(q.data)}
      initial={q.data}
      products={products.data.items.filter((p) => p.isActive)}
    />
  );
}

const digits = (v: string, max: number) => v.replace(/\D/g, '').slice(0, max);
const num = (v: string) => (v === '' ? 0 : Number(v));

interface TierDraft {
  key: number;
  minPacks: string;
  pct: string;
}

function DiscountForm({ initial, products }: { initial: DiscountRule; products: AdminProduct[] }) {
  const { t, i18n } = useTranslation();
  const session = useSession();
  const { user } = useAuth();
  const qc = useQueryClient();
  const canEdit = user?.role === Role.ADMIN;
  const [enabled, setEnabled] = useState(initial.enabled);
  const [pcts, setPcts] = useState<Record<string, string>>(() =>
    Object.fromEntries(initial.products.map((p) => [p.productId, String(p.pct)])),
  );
  const [tiers, setTiers] = useState<TierDraft[]>(() =>
    initial.tiers.map((x, i) => ({ key: i, minPacks: String(x.minPacks), pct: String(x.pct) })),
  );
  const [busy, setBusy] = useState(false);

  const draft = discountRuleSchema.safeParse({
    enabled,
    products: Object.entries(pcts)
      .filter(([, v]) => num(v) > 0)
      .map(([productId, v]) => ({ productId, pct: num(v) })),
    tiers: tiers
      .filter((x) => x.minPacks !== '' || x.pct !== '')
      .map((x) => ({ minPacks: num(x.minPacks), pct: num(x.pct) })),
  });
  const dirty = !draft.success || JSON.stringify(draft.data) !== JSON.stringify(initial);

  const save = async (rule: DiscountRule) => {
    setBusy(true);
    try {
      const next = await session.request('/admin/settings/discount', discountRuleSchema, {
        method: 'PUT',
        body: rule,
      });
      qc.setQueryData(KEY, next);
      toast.success(t('adminSettings.saved'));
    } catch (err) {
      toast.error(errorMessage(t, err));
    } finally {
      setBusy(false);
    }
  };

  const nameOf = (p: AdminProduct) =>
    i18n.language === 'ru' ? p.name.ru : i18n.language === 'uz-Cyrl' ? p.name.uzCyrl : p.name.uz;

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center gap-2.5">
        <span className="grid size-9 place-items-center rounded-md bg-warning-soft text-warning [&_svg]:size-5">
          <Percent aria-hidden />
        </span>
        <h2 className="font-heading text-md font-bold">{t('discount.adminTitle')}</h2>
      </div>
      <label className="flex min-h-13 cursor-pointer items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-[15px] font-medium">{t('discount.enable')}</span>
          <span className="block text-sm text-2">{t('discount.enableHint')}</span>
        </span>
        <Switch
          aria-label={t('discount.enable')}
          checked={enabled}
          disabled={busy || !canEdit}
          onCheckedChange={setEnabled}
        />
      </label>

      {enabled ? (
        <>
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-2">{t('discount.byProduct')}</h3>
            {products.length === 0 ? (
              <p className="text-sm text-2">{t('discount.noProducts')}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
                {products.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-3 py-1.5">
                    <span className="min-w-0 flex-1 truncate text-[15px]">{nameOf(p)}</span>
                    <Input
                      aria-label={t('discount.pctFor', { name: nameOf(p) })}
                      inputMode="numeric"
                      placeholder="0"
                      suffix="%"
                      containerClassName="w-24 shrink-0"
                      value={pcts[p.id] ?? ''}
                      disabled={!canEdit}
                      onChange={(e) => {
                        const v = digits(e.target.value, 2);
                        setPcts((prev) => ({ ...prev, [p.id]: v }));
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-2">{t('discount.byPacks')}</h3>
            <p className="text-sm text-2">{t('discount.byPacksHint')}</p>
            {tiers.map((x) => (
              <div key={x.key} className="flex items-end gap-2">
                <Input
                  label={t('discount.minPacks')}
                  inputMode="numeric"
                  containerClassName="flex-1"
                  value={x.minPacks}
                  disabled={!canEdit}
                  onChange={(e) => {
                    const v = digits(e.target.value, 5);
                    setTiers((prev) =>
                      prev.map((y) => (y.key === x.key ? { ...y, minPacks: v } : y)),
                    );
                  }}
                />
                <Input
                  label={t('discount.pct')}
                  inputMode="numeric"
                  suffix="%"
                  containerClassName="w-28"
                  value={x.pct}
                  disabled={!canEdit}
                  onChange={(e) => {
                    const v = digits(e.target.value, 2);
                    setTiers((prev) => prev.map((y) => (y.key === x.key ? { ...y, pct: v } : y)));
                  }}
                />
                {canEdit ? (
                  <IconButton
                    label={t('discount.removeTier')}
                    variant="ghost"
                    icon={<Trash2 aria-hidden />}
                    onClick={() => {
                      setTiers((prev) => prev.filter((y) => y.key !== x.key));
                    }}
                  />
                ) : null}
              </div>
            ))}
            {canEdit && tiers.length < 10 ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setTiers((prev) => [
                    ...prev,
                    { key: Math.max(-1, ...prev.map((y) => y.key)) + 1, minPacks: '', pct: '' },
                  ]);
                }}
              >
                <Plus aria-hidden />
                {t('discount.addTier')}
              </Button>
            ) : null}
            <p className="rounded-md bg-warning-soft p-3 text-sm font-medium text-warning">
              {t('discount.example')}
            </p>
          </section>
        </>
      ) : null}

      {!draft.success && enabled ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {t('discount.invalid')}
        </p>
      ) : null}
      {canEdit ? (
        <Button
          disabled={!dirty || !draft.success}
          loading={busy}
          onClick={() => {
            if (draft.success) void save(draft.data);
          }}
        >
          {t('common.save')}
        </Button>
      ) : null}
    </Card>
  );
}
