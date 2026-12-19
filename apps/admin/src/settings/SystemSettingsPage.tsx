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
  Switch,
  Skeleton,
  SkeletonGroup,
  toast,
  Icon,
  IconTile3D,
  type ListIconTone,
} from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronRight, DatabaseBackup, FileSpreadsheet, Mail } from 'lucide-react';
import { useState, type ReactNode, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { OrderFlowCard } from './OrderFlowCard';
import { ScheduleCard } from './ScheduleCard';
import { BonusCard } from './BonusCard';
import { DiscountCard } from './DiscountCard';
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
        <SettingsLink
          to="/system-settings/telegram"
          icon={<Icon.SetTelegram />}
          tone="sky"
          title={t('tg.title')}
          hint={t('tg.subtitle')}
        />
        <SettingsLink
          to="/system-settings/mail"
          icon={<Mail />}
          tone="violet"
          title={t('mail.title')}
          hint={t('mail.subtitle')}
        />
        <SettingsLink
          to="/system-settings/backup"
          icon={<DatabaseBackup />}
          tone="indigo"
          title={t('backup.title')}
          hint={t('backup.linkHint')}
        />
        <SettingsLink
          to="/system-settings/data"
          icon={<FileSpreadsheet />}
          tone="success"
          title={t('setup.link')}
          hint={t('setup.linkHint')}
        />
        <OrderFlowCard />
        <ScheduleCard />
        <BonusCard />
        <DiscountCard />
        {body}
        <RequisitesCard />
      </PageBody>
    </>
  );
}

function SettingsLink({
  to,
  icon,
  tone,
  title,
  hint,
}: {
  to:
    | '/system-settings/telegram'
    | '/system-settings/mail'
    | '/system-settings/data'
    | '/system-settings/backup';
  icon: ReactNode;
  tone: ListIconTone;
  title: string;
  hint: string;
}) {
  return (
    <Link
      to={to}
      className="flex min-h-16 items-center gap-3 rounded-lg border border-border/70 bg-surface p-4 shadow-xs transition-colors duration-(--dur-fast) hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
    >
      <IconTile3D tone={tone}>{icon}</IconTile3D>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        <span className="block truncate text-sm text-3">{hint}</span>
      </span>
      <ChevronRight aria-hidden className="size-4.5 text-3" />
    </Link>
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
          <div className="divide-y divide-border/70 overflow-hidden rounded-md border border-border/70">
            <label className="flex min-h-13 cursor-pointer items-center justify-between gap-3 px-4 py-2">
              <span className="text-[15px] font-medium">{t('adminSettings.agentReceipt')}</span>
              <Switch
                aria-label={t('adminSettings.agentReceipt')}
                checked={v.enabledAgent}
                onCheckedChange={(x) => {
                  setV({ ...v, enabledAgent: x });
                }}
              />
            </label>
            <label className="flex min-h-13 cursor-pointer items-center justify-between gap-3 px-4 py-2">
              <span className="text-[15px] font-medium">{t('adminSettings.courierReceipt')}</span>
              <Switch
                aria-label={t('adminSettings.courierReceipt')}
                checked={v.enabledCourier}
                onCheckedChange={(x) => {
                  setV({ ...v, enabledCourier: x });
                }}
              />
            </label>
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
              className="self-start"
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
