import { useSession } from '@barff/core';
import { MAX_GRACE_DAYS, type VendorSubscription } from '@barff/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  Input,
  MoneyInput,
  PageBody,
  PageHeader,
  SkeletonCard,
  SkeletonGroup,
  Textarea,
  toast,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, LockOpen } from 'lucide-react';
import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  VENDOR_KEY,
  lockSubscription,
  unlockSubscription,
  updateSubscription,
  vendorSubscriptionQuery,
} from '../api';

function SettingsForm({ sub }: { sub: VendorSubscription }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [fee, setFee] = useState<number | null>(sub.monthlyFee);
  const [grace, setGrace] = useState(String(sub.graceDays));
  const [plan, setPlan] = useState(sub.plan);

  const graceNum = Number(grace);
  const graceOk =
    grace !== '' && Number.isInteger(graceNum) && graceNum >= 0 && graceNum <= MAX_GRACE_DAYS;
  const feeOk = fee !== null && fee >= 0;
  const planOk = plan.trim().length > 0;

  const mutation = useMutation({
    mutationFn: () =>
      updateSubscription(session, {
        monthlyFee: fee ?? 0,
        graceDays: graceNum,
        plan: plan.trim(),
      }),
    onSuccess: (next) => {
      qc.setQueryData([...VENDOR_KEY, 'subscription'], next);
      toast.success(t('smy.saved'));
    },
    onError: (e) => {
      toast.error(e.message);
    },
  });

  const submit = (e: SyntheticEvent) => {
    e.preventDefault();
    if (graceOk && feeOk && planOk) mutation.mutate();
  };

  return (
    <Card padding="lg">
      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        <h2 className="text-lg font-semibold text-1">{t('smy.settingsTitle')}</h2>
        <MoneyInput
          label={t('license.monthlyFee')}
          value={fee}
          onValueChange={setFee}
          error={feeOk ? null : t('smy.invalidAmount')}
        />
        <Input
          type="number"
          inputMode="numeric"
          min={0}
          max={MAX_GRACE_DAYS}
          label={t('smy.graceDays')}
          hint={t('smy.graceDaysHint')}
          value={grace}
          onChange={(e) => {
            setGrace(e.target.value);
          }}
          error={graceOk ? null : t('smy.graceDaysHint')}
        />
        <Input
          label={t('smy.planName')}
          value={plan}
          maxLength={40}
          onChange={(e) => {
            setPlan(e.target.value);
          }}
        />
        <Button
          type="submit"
          className="self-start"
          loading={mutation.isPending}
          disabled={!graceOk || !feeOk || !planOk}
        >
          {t('smy.save')}
        </Button>
      </form>
    </Card>
  );
}

function DangerZone({ sub }: { sub: VendorSubscription }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const locked = sub.manualLock;

  const confirm = async () => {
    const r = reason.trim();
    if (r.length < 3) {
      setError(t('smy.reasonRequired'));
      throw new Error('reason');
    }
    try {
      const next = locked
        ? await unlockSubscription(session, r)
        : await lockSubscription(session, r);
      qc.setQueryData([...VENDOR_KEY, 'subscription'], next);
      void qc.invalidateQueries({ queryKey: VENDOR_KEY });
      toast.success(t('smy.saved'));
      setReason('');
      setError(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      throw e;
    }
  };

  return (
    <Card padding="lg" className="flex flex-col gap-3 border-danger">
      <h2 className="text-lg font-semibold text-danger">{t('smy.danger')}</h2>
      <p className="text-sm text-2">{locked ? t('smy.unlockText') : t('smy.lockText')}</p>
      {locked ? (
        <p className="text-sm font-semibold text-danger">
          {t('smy.locked', { reason: sub.lockReason ?? '—' })}
        </p>
      ) : null}
      <ConfirmDialog
        title={locked ? t('smy.unlock') : t('smy.lock')}
        description={locked ? t('smy.unlockText') : t('smy.lockText')}
        confirmLabel={locked ? t('smy.unlock') : t('smy.lock')}
        tone={locked ? 'primary' : 'danger'}
        onConfirm={confirm}
        onOpenChange={(o) => {
          if (!o) setError(null);
        }}
        trigger={
          <Button
            variant={locked ? 'success' : 'danger'}
            className="self-start"
            iconLeft={locked ? <LockOpen aria-hidden /> : <Lock aria-hidden />}
          >
            {locked ? t('smy.unlock') : t('smy.lock')}
          </Button>
        }
      >
        <Textarea
          label={t('smy.reason')}
          value={reason}
          rows={2}
          maxLength={255}
          required
          error={error}
          onChange={(e) => {
            setReason(e.target.value);
            setError(null);
          }}
        />
      </ConfirmDialog>
    </Card>
  );
}

/** SMY Control → Boshqaruv: summa, imtiyozli kunlar, tarif; bloklash (docs/09 §7). */
export function ControlPage() {
  const { t } = useTranslation();
  const session = useSession();
  const sub = useQuery(vendorSubscriptionQuery(session));

  return (
    <>
      <PageHeader title={t('nav.control')} />
      <PageBody className="flex max-w-3xl flex-col gap-6">
        {sub.isPending ? (
          <SkeletonGroup className="flex flex-col gap-4">
            <SkeletonCard className="h-72" />
            <SkeletonCard className="h-36" />
          </SkeletonGroup>
        ) : sub.isError ? (
          <ErrorState
            title={t('license.loadError')}
            onRetry={() => void sub.refetch()}
            retrying={sub.isFetching}
          />
        ) : (
          <>
            <SettingsForm key={sub.data.updatedAt} sub={sub.data} />
            <DangerZone sub={sub.data} />
          </>
        )}
      </PageBody>
    </>
  );
}
