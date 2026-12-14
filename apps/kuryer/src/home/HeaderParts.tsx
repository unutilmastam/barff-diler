import { useAuth, useSession } from '@barff/core';
import { UserAvatar, cn } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { tasksQuery } from '../tasks/api';
import { DutySwitch } from '../tasks/Duty';

/** B31: sarlavhada qo'ng'iroqcha oldida — «Ish / Dam» (mijoz talabi). */
export function HeaderDuty() {
  const session = useSession();
  const q = useQuery(tasksQuery(session));
  if (!q.data) return <span aria-hidden className="h-9 w-20" />;
  return <DutySwitch status={q.data.courierStatus} consent={q.data.trackingConsent} />;
}

/** B31: o'ng burchakda aylana rasm (Sozlamalarga), «Ish» da yashil nuqta. */
export function HeaderAvatar() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const session = useSession();
  const q = useQuery(tasksQuery(session));
  if (!user) return null;
  const onDuty = q.data !== undefined && q.data.courierStatus !== 'OFF';
  return (
    <Link
      to="/settings"
      aria-label={t('courier.app.settings')}
      className="relative grid size-11 shrink-0 place-items-center rounded-full focus-visible:shadow-ring focus-visible:outline-none"
    >
      <UserAvatar name={user.fullName} src={user.avatarUrl} className="size-11 text-sm" />
      <span
        aria-hidden
        className={cn(
          'absolute right-0 bottom-0 size-3.5 rounded-full ring-2 ring-surface',
          onDuty ? 'bg-success' : 'bg-fg-muted',
        )}
      />
      <span className="sr-only">{onDuty ? t('courier.app.onDuty') : t('courier.app.offDuty')}</span>
    </Link>
  );
}
