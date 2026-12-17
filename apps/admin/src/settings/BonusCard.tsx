import { errorMessage, useAuth, useSession } from '@barff/core';
import {
  BONUS_RULE_DEFAULT,
  Role,
  bonusRuleSchema,
  type BonusRule,
  type BonusScope,
} from '@barff/shared';
import {
  Button,
  Card,
  ErrorState,
  Input,
  SegmentedControl,
  Skeleton,
  Switch,
  toast,
} from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const KEY = ['admin', 'settings', 'bonus'];

/**
 * B75: Tizim sozlamalari → Bonus. "Har N blokka M blok bonus" (har mahsulot o'zidan).
 * Yoqilsa agentlarning Sozlamalarida "Bonus" tugmasi chiqadi; o'chirilsa — taqiqlanadi.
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

function BonusForm({ initial }: { initial: BonusRule }) {
  const { t } = useTranslation();
  const session = useSession();
  const { user } = useAuth();
  const qc = useQueryClient();
  const canEdit = user?.role === Role.ADMIN;
  const [enabled, setEnabled] = useState(initial.enabled);
  const [every, setEvery] = useState(String(initial.everyPacks));
  const [bonus, setBonus] = useState(String(initial.bonusPacks));
  const [scope, setScope] = useState<BonusScope>(initial.scope);
  const [busy, setBusy] = useState(false);

  const draft = bonusRuleSchema.safeParse({
    enabled,
    everyPacks: toInt(every),
    bonusPacks: toInt(bonus),
    scope,
  });
  const dirty =
    enabled !== initial.enabled ||
    toInt(every) !== initial.everyPacks ||
    toInt(bonus) !== initial.bonusPacks ||
    scope !== initial.scope;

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

  const example = draft.success ? draft.data : BONUS_RULE_DEFAULT;
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center gap-2.5">
        <span className="grid size-9 place-items-center rounded-md bg-success-soft text-success [&_svg]:size-5">
          <Gift aria-hidden />
        </span>
        <h2 className="font-heading text-md font-bold">{t('bonus.adminTitle')}</h2>
      </div>
      <label className="flex min-h-13 cursor-pointer items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-[15px] font-medium">{t('bonus.allowAgents')}</span>
          <span className="block text-sm text-2">{t('bonus.allowAgentsHint')}</span>
        </span>
        <Switch
          aria-label={t('bonus.allowAgents')}
          checked={enabled}
          disabled={busy || !canEdit}
          onCheckedChange={setEnabled}
        />
      </label>
      {/* B81: har mahsulot alohida yoki buyurtmadagi barcha mahsulot birga. */}
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-2">{t('bonus.scopeLabel')}</span>
        <SegmentedControl
          aria-label={t('bonus.scopeLabel')}
          value={scope}
          onValueChange={(v) => {
            if (canEdit && (v === 'product' || v === 'order')) setScope(v);
          }}
          items={(['order', 'product'] as const).map((v) => ({
            value: v,
            label: t(`bonus.scope.${v}`),
          }))}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Input
          label={t('bonus.every')}
          inputMode="numeric"
          value={every}
          disabled={!canEdit}
          onChange={(e) => {
            setEvery(e.target.value.replace(/\D/g, '').slice(0, 4));
          }}
        />
        <Input
          label={t('bonus.give')}
          inputMode="numeric"
          value={bonus}
          disabled={!canEdit}
          onChange={(e) => {
            setBonus(e.target.value.replace(/\D/g, '').slice(0, 3));
          }}
        />
      </div>
      <p className="rounded-md bg-success-soft p-3 text-sm font-medium text-success">
        {t(scope === 'order' ? 'bonus.exampleOrder' : 'bonus.example', {
          every: example.everyPacks,
          bonus: example.bonusPacks,
          every2: example.everyPacks * 2,
          bonus2: example.bonusPacks * 2,
        })}
      </p>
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
