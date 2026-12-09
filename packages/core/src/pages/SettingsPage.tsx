import { formatUzPhone, LOCALES, type Locale } from '@barff/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  PageBody,
  PageHeader,
  SegmentedControl,
  Sheet,
  ThemeToggle,
  toast,
} from '@barff/ui';
import { useNavigate } from '@tanstack/react-router';
import {
  BellRing,
  ChevronRight,
  KeyRound,
  Languages,
  LogOut,
  Palette,
  UserRound,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/context';
import { isLocale, LOCALE_LABELS, setLocale } from '../i18n';
import { APP_VERSION } from '../version';
import { ChangePasswordForm } from './ChangePasswordForm';

function Section({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-4">
      <h2 className="flex items-center gap-2.5 font-heading text-md font-bold [&_svg]:size-5 [&_svg]:text-primary">
        {icon}
        {title}
      </h2>
      {children}
    </Card>
  );
}

/** /settings (docs/06 "Umumiy"): til, mavzu, push, parol, chiqish. */
export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { user, session } = useAuth();
  const navigate = useNavigate();
  const [pwOpen, setPwOpen] = useState(false);
  const locale: Locale = isLocale(i18n.language) ? i18n.language : 'uz';

  const changeLocale = async (next: Locale) => {
    await setLocale(i18n, next);
    try {
      await session.updateLocale(next);
      toast.success(t('settings.languageSaved'));
    } catch {
      // Tarmoq bo'lmasa ham lokal til o'zgaradi; serverga keyin saqlanadi.
    }
  };

  return (
    <>
      <PageHeader title={t('settings.title')} />
      <PageBody className="grid max-w-3xl gap-4 md:gap-5">
        {user ? (
          <Section icon={<UserRound aria-hidden />} title={t('settings.account')}>
            <dl className="grid gap-1 text-sm">
              <dt className="sr-only">{t('auth.phone')}</dt>
              <dd className="font-heading text-lg font-bold">{user.fullName}</dd>
              {user.phone ? (
                <dd className="text-2 tabular-nums">{formatUzPhone(user.phone)}</dd>
              ) : null}
              {user.login ? <dd className="text-2">{user.login}</dd> : null}
              <dd className="text-2">{t(`roles.${user.role}`)}</dd>
            </dl>
          </Section>
        ) : null}

        <Section icon={<Languages aria-hidden />} title={t('settings.language')}>
          <SegmentedControl
            aria-label={t('settings.language')}
            fullWidth
            value={locale}
            onValueChange={(v) => {
              if (isLocale(v)) void changeLocale(v);
            }}
            items={LOCALES.map((l) => ({ value: l, label: LOCALE_LABELS[l] }))}
          />
        </Section>

        <Section icon={<Palette aria-hidden />} title={t('settings.theme')}>
          <ThemeToggle
            labels={{
              group: t('settings.theme'),
              light: t('settings.themeLight'),
              dark: t('settings.themeDark'),
              system: t('settings.themeSystem'),
            }}
          />
        </Section>

        <Section icon={<BellRing aria-hidden />} title={t('settings.notifications')}>
          <p className="text-sm text-2">{t('settings.pushSoon')}</p>
        </Section>

        <Section icon={<KeyRound aria-hidden />} title={t('settings.security')}>
          <Sheet
            open={pwOpen}
            onOpenChange={setPwOpen}
            title={t('password.title')}
            trigger={
              <button
                type="button"
                className="flex min-h-12 w-full cursor-pointer items-center justify-between rounded-md border border-border bg-surface px-4 text-left font-semibold transition-colors duration-(--dur) hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
              >
                {t('password.title')}
                <ChevronRight aria-hidden className="size-5 text-3" />
              </button>
            }
          >
            <ChangePasswordForm
              onDone={() => {
                setPwOpen(false);
                toast.success(t('password.success'));
              }}
            />
          </Sheet>
        </Section>

        <ConfirmDialog
          title={t('settings.logoutConfirm')}
          confirmLabel={t('settings.logout')}
          cancelLabel={t('common.cancel')}
          tone="danger"
          onConfirm={async () => {
            await session.logout();
            await navigate({ to: '/login', replace: true });
          }}
          trigger={
            <Button variant="danger" size="lg" fullWidth iconLeft={<LogOut aria-hidden />}>
              {t('settings.logout')}
            </Button>
          }
        />

        <p className="text-center text-xs text-3">
          {t('settings.version')}: {APP_VERSION}
        </p>
      </PageBody>
    </>
  );
}
