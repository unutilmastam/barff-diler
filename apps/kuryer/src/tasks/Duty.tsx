import { useAuth, useSession } from '@barff/core';
import { Button, ConfirmDialog, UserAvatar, cn } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { MapPin, MapPinOff, Moon, Power } from 'lucide-react';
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

/**
 * B26 (R22): «Ish / Dam» — bitta uzunchoq tugma, bosilganda holat almashadi.
 * Ish — yashil, Dam — qizil; rang bilan birga matn va ikonka (faqat rangga tayanmaydi).
 * «Ish» ga birinchi o'tishda bir martalik rozilik (SAVOLLAR 97) saqlanadi.
 */
export function DutySwitch({
  status,
  consent,
}: {
  status: 'FREE' | 'BUSY' | 'OFF';
  consent: boolean;
}) {
  const { t } = useTranslation();
  const { duty, goOnDuty, dialog } = useGoOnDuty(consent);
  const onDuty = status !== 'OFF';
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={onDuty}
        aria-label={t('courier.status.label')}
        disabled={duty.isPending}
        onClick={() => {
          if (onDuty) duty.mutate({ status: 'OFF' });
          else goOnDuty();
        }}
        className={cn(
          'relative inline-flex h-9 min-w-20 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 text-sm font-bold text-on-status shadow-sm',
          'transition-[background-color,box-shadow] duration-(--dur) ease-out',
          'after:absolute after:inset-x-0 after:-inset-y-1 after:content-[""]',
          'focus-visible:shadow-ring focus-visible:outline-none disabled:opacity-60',
          onDuty ? 'bg-success' : 'bg-danger',
        )}
      >
        {onDuty ? (
          <span aria-hidden className="size-2 animate-pulse-dot rounded-full bg-current" />
        ) : (
          <Moon aria-hidden className="size-4" />
        )}
        {onDuty ? t('courier.status.work') : t('courier.status.off')}
      </button>
      {dialog}
    </>
  );
}

/**
 * B26 (R22): kuryer ilovasi tepasidagi sariq karta — chapda aylana rasm (ingichka oq halqa),
 * yonida ism va kichik «Kuryer», o'ngda «Ish / Dam». Matn to'q (sariq fonda AA).
 */
export function CourierCard({
  status,
  consent,
}: {
  status: 'FREE' | 'BUSY' | 'OFF';
  consent: boolean;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  if (!user) return null;
  return (
    <section
      aria-label={user.fullName}
      data-testid="courier-card"
      className="flex items-start gap-3 rounded-xl bg-courier-card p-4 text-courier-card-fg shadow-sm"
    >
      <UserAvatar
        name={user.fullName}
        src={user.avatarUrl}
        className="size-14 text-lg ring-2 ring-avatar-ring"
      />
      <div className="flex min-w-0 flex-1 flex-col justify-center self-center">
        <p className="truncate font-heading text-lg leading-tight font-bold">{user.fullName}</p>
        <p className="text-xs font-medium opacity-80">{t('roles.COURIER')}</p>
      </div>
      <DutySwitch status={status} consent={consent} />
    </section>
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
        'inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium',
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
