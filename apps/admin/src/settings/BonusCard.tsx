import { errorMessage, useAuth, useSession } from '@barff/core';
import {
  Role,
  bonusRuleSchema,
  type BonusPart,
  type BonusRule,
  type BonusScope,
} from '@barff/shared';
import { Button, Card, ErrorState, Input, Skeleton, Switch, toast } from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const KEY = ['admin', 'settings', 'bonus'];

/**
 * B75/B82: Tizim sozlamalari → Bonus. Ikki mustaqil qoida, har biri alohida yoqiladi:
 * "barcha mahsulot birga" va "har mahsulot alohida". Biri yoqilsa agentlarda "Bonus" chiqadi.
 */
export function BonusCard() {
  const { t } = useTranslation();
  const session = useSession();
  const q = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => session.request('/admin/settings/bonus', bonusRuleSchema, { signal }),
  });

  if (q.isPending) return <Skeleton className="h-48" />;
  if (q.isError) {
    return (
      <ErrorState
        title={t('adminSettings.loadError')}
        description={errorMessage(t, q.error)}
        retryLabel={t('common.retry')}
        retrying={q.isFetching}
        onRetry={() => void q.refetch()}
      />
    );
  }
  return <BonusForm key={JSON.stringify(q.data)} initial={q.data} />;
}

const toInt = (v: string) => {
  const n = Number(v.replace(/\D/g, ''));
  return Number.isFinite(n) ? n : 0;
};

interface PartDraft {
  enabled: boolean;
  every: string;
  bonus: string;
}

const draftOf = (p: BonusPart): PartDraft => ({
  enabled: p.enabled,
  every: String(p.everyPacks),
  bonus: String(p.bonusPacks),
});
const partOf = (d: PartDraft) => ({
  enabled: d.enabled,
  everyPacks: toInt(d.every),
  bonusPacks: toInt(d.bonus),
});

/** B82: bitta qoida — o'z tugmasi, sozlamasi va misoli bilan. */
function PartFields({
  scope,
  value,
  onChange,
  disabled,
}: {
  scope: BonusScope;
  value: PartDraft;
  onChange: (next: PartDraft) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const every = toInt(value.every) || 1;
  const bonus = toInt(value.bonus) || 1;
  return (
    <section
      data-testid={`bonus-${scope}`}
      className="flex flex-col gap-3 rounded-lg border border-border p-3"
    >
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold">{t(`bonus.scope.${scope}`)}</span>
          <span className="block text-sm text-2">{t(`bonus.scopeHint.${scope}`)}</span>
        </span>
        <Switch
          aria-label={t(`bonus.scope.${scope}`)}
          checked={value.enabled}
          disabled={disabled}
          onCheckedChange={(enabled) => {
            onChange({ ...value, enabled });
          }}
        />
      </label>
      {value.enabled ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t('bonus.every')}
              inputMode="numeric"
              value={value.every}
              disabled={disabled}
              onChange={(e) => {
                onChange({ ...value, every: e.target.value.replace(/\D/g, '').slice(0, 4) });
              }}
            />
            <Input
              label={t('bonus.give')}
              inputMode="numeric"
              value={value.bonus}
              disabled={disabled}
              onChange={(e) => {
                onChange({ ...value, bonus: e.target.value.replace(/\D/g, '').slice(0, 3) });
              }}
            />
          </div>
          <p className="rounded-md bg-success-soft p-3 text-sm font-medium text-success">
            {t(scope === 'order' ? 'bonus.exampleOrder' : 'bonus.example', {
              every,
              bonus,
              every2: every * 2,
              bonus2: bonus * 2,
            })}
          </p>
        </>
      ) : null}
    </section>
  );
}

function BonusForm({ initial }: { initial: BonusRule }) {
  const { t } = useTranslation();
  const session = useSession();
  const { user } = useAuth();
  const qc = useQueryClient();
  const canEdit = user?.role === Role.ADMIN;
  const [product, setProduct] = useState(() => draftOf(initial.product));
  const [order, setOrder] = useState(() => draftOf(initial.order));
  const [busy, setBusy] = useState(false);

  const draft = bonusRuleSchema.safeParse({ product: partOf(product), order: partOf(order) });
  const dirty =
    JSON.stringify({ product: partOf(product), order: partOf(order) }) !==
    JSON.stringify({ product: initial.product, order: initial.order });

  const save = async (rule: BonusRule) => {
    setBusy(true);
    try {
      const next = await session.request('/admin/settings/bonus', bonusRuleSchema, {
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

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center gap-2.5">
        <span className="grid size-9 place-items-center rounded-md bg-success-soft text-success [&_svg]:size-5">
          <Gift aria-hidden />
        </span>
        <span className="min-w-0">
          <h2 className="font-heading text-md font-bold">{t('bonus.adminTitle')}</h2>
          <span className="block text-sm text-2">{t('bonus.adminHint')}</span>
        </span>
      </div>
      <PartFields scope="order" value={order} onChange={setOrder} disabled={busy || !canEdit} />
      <PartFields
        scope="product"
        value={product}
        onChange={setProduct}
        disabled={busy || !canEdit}
      />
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
