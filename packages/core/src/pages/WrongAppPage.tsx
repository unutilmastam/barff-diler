import { APPS, appForRole } from '@barff/shared';
import { AuthLayout, Button, buttonClass, cn } from '@barff/ui';
import { ExternalLink, LogOut } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useAppInfo, useAuth } from '../auth/context';
import { useAppDefinition, smyVariantFor } from '../router/definition';

/** Boshqa rol kirsa (docs/01 §4): "Bu ilova kuryerlar uchun" + to'g'ri ilovaga havola. */
export function WrongAppPage() {
  const { t } = useTranslation();
  const { user, session } = useAuth();
  const app = useAppInfo();
  const def = useAppDefinition();
  const navigate = useNavigate();
  if (!user) return null;
  const target = appForRole(user.role);
  const roles = APPS[app.id].roles.map((r) => t(`roles.${r}`)).join(', ');

  return (
    <AuthLayout
      smyVariant={smyVariantFor(app.id)}
      appName={app.name}
      appIcon={def.icon}
      tagline={def.tagline}
      title={t('wrongApp.title', { roles })}
      subtitle={t('wrongApp.text', { role: t(`roles.${user.role}`), app: target.name })}
    >
      <div className="flex flex-col gap-3">
        <a
          href={target.base}
          className={cn(buttonClass('primary', 'lg', true), 'focus-visible:shadow-ring')}
        >
          <ExternalLink aria-hidden className="size-5" />
          {t('wrongApp.open', { app: target.name })}
        </a>
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          iconLeft={<LogOut aria-hidden />}
          onClick={() => {
            void session.logout().then(() => navigate({ to: '/login', replace: true }));
          }}
        >
          {t('wrongApp.logout')}
        </Button>
      </div>
    </AuthLayout>
  );
}
