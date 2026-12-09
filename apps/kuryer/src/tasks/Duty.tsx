import { useSession } from '@barff/core';
import { Button, ConfirmDialog, SegmentedControl, cn } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { MapPin, MapPinOff, Power } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { tasksQuery } from './api';
import { useDutyMutation, useGpsState, useLocationReporter } from './duty';

/** Har sahifa ustida (layoutExtra): «Ishdaman» bo'lsa GPS kuzatuvi ishlaydi. */
export function DutyTracker() {
  const session = useSession();
  const q = useQuery(tasksQuery(session));
  const onDuty = q.data !== undefined && q.data.courierStatus !== 'OFF';
  const onTheWay = q.data?.items.some((x) => x.status === 'ON_THE_WAY') ?? false;
  useLocationReporter(onDuty, onTheWay);
  return null;
}

/** Bir martalik rozilik (docs/11 §9): nima, qachon, kim ko'radi. */
function ConsentDialog({
  open,
  onOpenChange,
  onAccept,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onAccept: () => Promise<void>;
}) {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('courier.consent.title')}
      description={t('courier.consent.text')}
      confirmLabel={t('courier.consent.accept')}
      cancelLabel={t('courier.consent.cancel')}
      onConfirm={onAccept}
    >
      <ul className="flex list-disc flex-col gap-1 ps-5 text-sm text-fg-muted">
        <li>{t('courier.consent.when')}</li>
        <li>{t('courier.consent.who')}</li>
        <li>{t('courier.consent.off')}</li>
      </ul>
    </ConfirmDialog>
  );
}

function useGoOnDuty(consentGiven: boolean) {
  const [consentOpen, setConsentOpen] = useState(false);
  const duty = useDutyMutation({
    onConsentRequired: () => {
      setConsentOpen(true);
    },
  });
  const goOnDuty = () => {
    if (consentGiven) duty.mutate({ status: 'FREE' });
    else setConsentOpen(true);
  };
  const dialog = (
    <ConsentDialog
      open={consentOpen}
      onOpenChange={setConsentOpen}
      onAccept={async () => {
        await duty.mutateAsync({ status: 'FREE', consent: true });
      }}
    />
  );
  return { duty, goOnDuty, dialog };
}

/** Topshiriqlar tepasidagi «Ishdaman / Dam» almashtirgich + GPS holati. */
export function DutySwitch({
  status,
  consent,
}: {
  status: 'FREE' | 'BUSY' | 'OFF';
  consent: boolean;
}) {
  const { t } = useTranslation();
  const { duty, goOnDuty, dialog } = useGoOnDuty(consent);
  return (
    <>
      <SegmentedControl
        aria-label={t('courier.status.label')}
        value={status === 'OFF' ? 'OFF' : 'FREE'}
        onValueChange={(v) => {
          if (v === 'FREE') goOnDuty();
          else if (v === 'OFF') duty.mutate({ status: 'OFF' });
        }}
        items={[
          {
            value: 'FREE',
            label: status === 'BUSY' ? t('courier.status.busy') : t('courier.status.on'),
          },
          { value: 'OFF', label: t('courier.status.off') },
        ]}
      />
      {dialog}
    </>
  );
}

/** Topshiriq sahifasida (ASSIGNED, «Dam»): qabul o'rniga — «Avval Ishdaman ni yoqing». */
export function OnDutyPrompt({ consent }: { consent: boolean }) {
  const { t } = useTranslation();
  const { duty, goOnDuty, dialog } = useGoOnDuty(consent);
  return (
    <div className="flex flex-col gap-2" data-testid="on-duty-prompt">
      <p className="rounded-lg bg-warning-soft p-3 text-sm font-medium text-warning" role="status">
        {t('courier.status.needOnDuty')}
      </p>
      <Button
        size="lg"
        fullWidth
        loading={duty.isPending}
        iconLeft={<Power aria-hidden className="size-5" />}
        onClick={goOnDuty}
      >
        {t('courier.status.goOn')}
      </Button>
      {dialog}
    </div>
  );
}

/** GPS holati (kichik belgi): yashil — yuborilmoqda, sariq — qidirilmoqda, qizil — ruxsat yo'q. */
export function GpsIndicator() {
  const { t } = useTranslation();
  const state = useGpsState();
  if (state === 'off') return null;
  const bad = state === 'denied' || state === 'unsupported';
  return (
    <span
      role="status"
      className={cn(
        'inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold',
        state === 'ok' && 'bg-success-soft text-success',
        state === 'searching' && 'bg-warning-soft text-warning',
        bad && 'bg-danger-soft text-danger',
      )}
    >
      {bad ? (
        <MapPinOff aria-hidden className="size-3.5" />
      ) : (
        <MapPin aria-hidden className="size-3.5" />
      )}
      {t(`courier.gps.${state}`)}
    </span>
  );
}
