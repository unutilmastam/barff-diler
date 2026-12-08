import { formatUzPhone } from '@barff/shared';
import { Card, PageBody, PageHeader } from '@barff/ui';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/context';
import { initials } from './initials';

/** Profil (Mijoz, Kuryer): hisob ma'lumoti + sozlamalarga havola. To'liq mazmuni keyingi bosqichlarda. */
export function ProfilePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  if (!user) return null;
  return (
    <>
      <PageHeader title={t('nav.profile')} />
      <PageBody className="grid max-w-3xl gap-4">
        <Card className="flex items-center gap-4">
          <span
            aria-hidden
            className="grid size-14 shrink-0 place-items-center rounded-full bg-grad-brand font-heading text-lg font-extrabold text-fg-inverse"
          >
            {initials(user.fullName)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-heading text-lg font-bold">{user.fullName}</p>
            <p className="text-sm text-2 tabular-nums">{formatUzPhone(user.phone)}</p>
            <p className="truncate text-sm text-2">
              {user.dealer ? user.dealer.companyName : t(`roles.${user.role}`)}
            </p>
          </div>
        </Card>
        <Link
          to="/settings"
          className="flex min-h-14 items-center gap-3 rounded-lg border border-border bg-surface px-4 font-semibold shadow-xs transition-colors duration-(--dur) hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
        >
          <Settings aria-hidden className="size-5 text-primary" />
          <span className="flex-1">{t('settings.title')}</span>
          <ChevronRight aria-hidden className="size-5 text-3" />
        </Link>
      </PageBody>
    </>
  );
}
