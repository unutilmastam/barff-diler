import { canUseApp, loginRequestSchema, type LoginRequest } from '@barff/shared';
import { AuthLayout, Button, PasswordInput, PhoneInput } from '@barff/ui';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/messages';
import { useAppInfo, useSession } from '../auth/context';
import { safeRedirect } from '../router/guards';
import { useAppDefinition } from '../router/definition';

/** /login (docs/06 "Umumiy"): logo, telefon (+998 maska), parol, "Kirish". */
export function LoginPage() {
  const { t } = useTranslation();
  const session = useSession();
  const app = useAppInfo();
  const def = useAppDefinition();
  const navigate = useNavigate();
  const search: { redirect?: string } = useSearch({ strict: false });
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginRequest, unknown, { phone: string; password: string }>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { phone: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const user = await session.login(values);
      if (!canUseApp(app.id, user.role)) await navigate({ to: '/wrong-app' });
      else if (user.mustChangePassword) await navigate({ to: '/change-password' });
      else await navigate({ href: safeRedirect(search.redirect), replace: true });
    } catch (e) {
      setFormError(errorMessage(t, e));
    }
  });

  return (
    <AuthLayout
      appName={app.name}
      appIcon={def.icon}
      tagline={def.tagline}
      title={t('auth.title')}
      subtitle={t('auth.subtitle')}
      footer={
        <>
          <p className="text-center text-3">{t('auth.forgot')}</p>
          {app.id === 'mijoz' ? (
            <a
              href="/apply/"
              className="inline-flex min-h-11 items-center rounded-md px-3 font-semibold text-primary hover:underline focus-visible:shadow-ring focus-visible:outline-none"
            >
              {t('auth.becomeDealer')}
            </a>
          ) : null}
        </>
      }
    >
      <form noValidate onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
        <Controller
          control={control}
          name="phone"
          render={({ field, fieldState }) => (
            <PhoneInput
              label={t('auth.phone')}
              name={field.name}
              value={field.value}
              onBlur={field.onBlur}
              ref={field.ref}
              onValueChange={(formatted) => {
                field.onChange(formatted);
              }}
              error={fieldState.error?.message}
              autoComplete="username"
              autoFocus
              required
            />
          )}
        />
        <PasswordInput
          label={t('auth.password')}
          showLabel={t('auth.showPassword')}
          hideLabel={t('auth.hidePassword')}
          autoComplete="current-password"
          required
          error={errors.password?.message}
          {...register('password')}
        />
        {formError ? (
          <p
            role="alert"
            className="rounded-md border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger"
          >
            {formError}
          </p>
        ) : null}
        <Button type="submit" size="lg" fullWidth loading={isSubmitting} className="mt-1">
          {t('auth.submit')}
        </Button>
      </form>
    </AuthLayout>
  );
}
