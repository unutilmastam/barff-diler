import { errorMessage, useAuth, useSession } from '@barff/core';
import { RECEIPT_WIDTHS, Role, receiptSettingsSchema, type ReceiptSettings } from '@barff/shared';
import {
  Button,
  Card,
  ErrorState,
  Input,
  PageBody,
  PageHeader,
  SegmentedControl,
  Skeleton,
  SkeletonGroup,
  toast,
} from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { RequisitesCard } from './RequisitesCard';

const KEY = ['admin', 'settings', 'receipts'];

/** Tizim sozlamalari → Cheklar (docs/14 §5), nakladnoy rekvizitlari (B12). */
export function SystemSettingsPage() {
  const { t } = useTranslation();
  const session = useSession();
  const settings = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) =>
      session.request('/admin/settings/receipts', receiptSettingsSchema, { signal }),
  });

  let body;
  if (settings.isPending) {
    body = (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-64" />
      </SkeletonGroup>
    );
  } else if (settings.isError) {
    body = (
      <ErrorState
        title={t('adminSettings.loadError')}
        description={errorMessage(t, settings.error)}
        retryLabel={t('common.retry')}
        retrying={settings.isFetching}
        onRetry={() => void settings.refetch()}
      />
    );
  } else {
    body = <ReceiptForm initial={settings.data} />;
  }

  return (
    <>
      <PageHeader title={t('nav.systemSettings')} />
      <PageBody className="flex max-w-2xl flex-col gap-4 pb-6">
        {body}
        <RequisitesCard />
      </PageBody>
    </>
  );
}

function ReceiptForm({ initial }: { initial: ReceiptSettings }) {
  const { t } = useTranslation();
  const session = useSession();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const readOnly = user?.role !== Role.ADMIN;
  const onOff = [
    { value: 'on', label: t('adminSettings.on') },
    { value: 'off', label: t('adminSettings.off') },
  ];

  const save = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    try {
      const next = await session.request('/admin/settings/receipts', receiptSettingsSchema, {
        method: 'PATCH',
        body: v,
      });
      qc.setQueryData(KEY, next);
      setV(next);
      toast.success(t('adminSettings.saved'));
    } catch (err) {
      toast.error(errorMessage(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <form className="flex flex-col gap-4" onSubmit={(e) => void save(e)}>
        <div>
          <h2 className="font-heading text-md font-bold">{t('adminSettings.receipts')}</h2>
          <p className="text-sm text-2">{t('adminSettings.receiptsHint')}</p>
        </div>
        <fieldset disabled={readOnly || busy} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">{t('adminSettings.agentReceipt')}</span>
            <SegmentedControl
              aria-label={t('adminSettings.agentReceipt')}
              items={onOff}
              value={v.enabledAgent ? 'on' : 'off'}
              onValueChange={(x) => {
                setV({ ...v, enabledAgent: x === 'on' });
              }}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">{t('adminSettings.courierReceipt')}</span>
            <SegmentedControl
              aria-label={t('adminSettings.courierReceipt')}
              items={onOff}
              value={v.enabledCourier ? 'on' : 'off'}
              onValueChange={(x) => {
                setV({ ...v, enabledCourier: x === 'on' });
              }}
            />
          </div>
          <Input
            label={t('adminSettings.phone')}
            hint={t('adminSettings.phoneHint')}
            value={v.phone}
            maxLength={30}
            inputMode="tel"
            onChange={(e) => {
              setV({ ...v, phone: e.target.value });
            }}
          />
          <Input
            label={t('adminSettings.footer')}
            value={v.footerText}
            maxLength={120}
            onChange={(e) => {
              setV({ ...v, footerText: e.target.value });
            }}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">{t('adminSettings.width')}</span>
            <SegmentedControl
              aria-label={t('adminSettings.width')}
              items={RECEIPT_WIDTHS.map((w) => ({ value: String(w), label: `${String(w)} mm` }))}
              value={String(v.defaultWidth)}
              onValueChange={(x) => {
                setV({ ...v, defaultWidth: x === '80' ? 80 : 58 });
              }}
            />
          </div>
        </fieldset>
        {readOnly ? null : (
          <Button type="submit" loading={busy} className="self-start">
            {t('adminSettings.save')}
          </Button>
        )}
      </form>
    </Card>
  );
}
