import { errorMessage, useAuth, useSession } from '@barff/core';
import { Role, orderFlowSettingsSchema } from '@barff/shared';
import { Card, ErrorState, Skeleton, Switch, toast } from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const KEY = ['admin', 'settings', 'orders'];

/**
 * Tizim sozlamalari → Buyurtma jarayoni (B20, docs/00 §6): yoqilsa ombor yangi buyurtmani
 * faqat admin/menejer tasdig'idan keyin oladi. Standart — o'chiq (ombor o'zi qabul qiladi).
 */
export function OrderFlowCard() {
  const { t } = useTranslation();
  const session = useSession();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) =>
      session.request('/admin/settings/orders', orderFlowSettingsSchema, { signal }),
  });

  if (q.isPending) return <Skeleton className="h-28" />;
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

  const change = async (on: boolean) => {
    setBusy(true);
    try {
      const next = await session.request('/admin/settings/orders', orderFlowSettingsSchema, {
        method: 'PUT',
        body: { requireAdminConfirmation: on },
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
      <h2 className="font-heading text-md font-bold">{t('adminSettings.orderFlow')}</h2>
      <label className="flex min-h-13 cursor-pointer items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-[15px] font-medium">{t('adminSettings.requireConfirm')}</span>
          <span className="block text-sm text-2">{t('adminSettings.requireConfirmHint')}</span>
        </span>
        <Switch
          aria-label={t('adminSettings.requireConfirm')}
          checked={q.data.requireAdminConfirmation}
          disabled={busy || user?.role !== Role.ADMIN}
          onCheckedChange={(x) => void change(x)}
        />
      </label>
    </Card>
  );
}
