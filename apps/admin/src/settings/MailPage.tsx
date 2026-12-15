import { errorMessage, useAuth, useSession } from '@barff/core';
import {
  emailSchema,
  mailSettingsSchema,
  mailSettingsUpdateSchema,
  type MailSettings,
  type MailSettingsUpdate,
} from '@barff/shared';
import {
  accentToneClass,
  Button,
  Card,
  cn,
  ConfirmDialog,
  ErrorState,
  Input,
  PageBody,
  PageHeader,
  PasswordInput,
  SegmentedControl,
  Skeleton,
  SkeletonGroup,
  Switch,
  toast,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Mail, MailCheck, Trash2, TriangleAlert } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

const KEY = ['admin', 'mail'];
const okSchema = z.object({ ok: z.literal(true) });

type Preset = 'cpanel' | 'gmail' | 'other';
const PRESETS: Record<Exclude<Preset, 'other'>, { host: string; port: number; secure: boolean }> = {
  cpanel: { host: 'mail.barff.uz', port: 465, secure: true },
  gmail: { host: 'smtp.gmail.com', port: 465, secure: true },
};

function presetOf(host: string | null): Preset {
  if (!host) return 'cpanel';
  if (host === PRESETS.gmail.host) return 'gmail';
  return host.startsWith('mail.') ? 'cpanel' : 'other';
}

/**
 * B61: Tizim sozlamalari → Elektron pochta (SMTP). Parolni tiklash xatlari shu pochtadan
 * yuboriladi. Parol serverda shifrlanadi va qaytib ko'rsatilmaydi.
 */
export function MailPage() {
  const { t } = useTranslation();
  const session = useSession();
  const status = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => session.request('/admin/mail', mailSettingsSchema, { signal }),
  });

  let body;
  if (status.isPending) {
    body = (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-96" />
      </SkeletonGroup>
    );
  } else if (status.isError) {
    body = (
      <ErrorState
        title={t('mail.loadError')}
        description={errorMessage(t, status.error)}
        retryLabel={t('common.retry')}
        retrying={status.isFetching}
        onRetry={() => void status.refetch()}
      />
    );
  } else {
    const s = status.data;
    body = (
      <>
        <StatusCard status={s} />
        {s.canStore ? (
          <MailForm key={`${s.host ?? ''}|${s.user ?? ''}`} initial={s} />
        ) : (
          <Card padding="md" className="flex gap-3 text-sm text-2">
            <TriangleAlert aria-hidden className="size-5 shrink-0 text-warning" />
            <p>{t('mail.noKey')}</p>
          </Card>
        )}
        {s.configured ? <TestCard /> : null}
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={t('mail.title')}
        subtitle={t('mail.subtitle')}
        leading={
          <Link
            to="/system-settings"
            aria-label={t('common.back')}
            className="grid size-11 shrink-0 place-items-center rounded-full text-2 hover:bg-surface-2 focus-visible:shadow-ring focus-visible:outline-none"
          >
            <ArrowLeft aria-hidden className="size-5.5" />
          </Link>
        }
      />
      <PageBody className="flex max-w-2xl flex-col gap-4 pb-6">{body}</PageBody>
    </>
  );
}

function StatusCard({ status }: { status: MailSettings }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const tone = status.configured ? 'done' : 'neutral';
  return (
    <Card padding="md" className="flex items-center gap-3">
      <span
        aria-hidden
        className={cn(
          'grid size-11 shrink-0 place-items-center rounded-full',
          accentToneClass[tone],
        )}
      >
        {status.configured ? <MailCheck className="size-5.5" /> : <Mail className="size-5.5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{t(status.configured ? 'mail.on' : 'mail.off')}</p>
        <p className="truncate text-sm text-3">
          {status.configured ? `${status.user ?? ''} · ${status.host ?? ''}` : t('mail.offHint')}
        </p>
      </div>
      {status.configured ? (
        <Button
          variant="ghost"
          className="text-danger"
          iconLeft={<Trash2 aria-hidden />}
          onClick={() => {
            setConfirm(true);
          }}
        >
          {t('mail.remove')}
        </Button>
      ) : null}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('mail.removeConfirm')}
        description={t('mail.removeText')}
        confirmLabel={t('mail.remove')}
        cancelLabel={t('common.cancel')}
        tone="danger"
        onConfirm={async () => {
          try {
            const next = await session.request('/admin/mail', mailSettingsSchema, {
              method: 'DELETE',
            });
            qc.setQueryData(KEY, next);
            toast.success(t('mail.removed'));
          } catch (e) {
            toast.error(errorMessage(t, e));
          }
        }}
      />
    </Card>
  );
}

function MailForm({ initial }: { initial: MailSettings }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [preset, setPreset] = useState<Preset>(presetOf(initial.host));
  const [host, setHost] = useState(initial.host ?? PRESETS.cpanel.host);
  const [port, setPort] = useState(String(initial.port ?? PRESETS.cpanel.port));
  const [secure, setSecure] = useState(initial.host ? initial.secure : true);
  const [user, setUser] = useState(initial.user ?? '');
  const [password, setPassword] = useState('');
  const [fromName, setFromName] = useState(initial.fromName ?? 'BARFF');
  const [errors, setErrors] = useState<
    Partial<Record<'host' | 'port' | 'user' | 'password', string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: MailSettingsUpdate) =>
      session.request('/admin/mail', mailSettingsSchema, { method: 'PUT', body }),
    onSuccess: (next) => {
      qc.setQueryData(KEY, next);
      setPassword('');
      toast.success(t('mail.saved'));
    },
    onError: (e) => {
      setFormError(errorMessage(t, e));
    },
  });

  const choose = (p: Preset) => {
    setPreset(p);
    if (p !== 'other') {
      setHost(PRESETS[p].host);
      setPort(String(PRESETS[p].port));
      setSecure(PRESETS[p].secure);
    }
  };

  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    const body = {
      host,
      port: Number(port),
      secure,
      user,
      fromName: fromName.trim() || 'BARFF',
      ...(password ? { password } : {}),
    };
    const parsed = mailSettingsUpdateSchema.safeParse(body);
    const next: typeof errors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const f = issue.path[0];
        if (f === 'host') next.host = t('mail.hostInvalid');
        if (f === 'port') next.port = t('mail.portInvalid');
        if (f === 'user') next.user = t('profile.emailInvalid');
      }
    }
    if (!password && !initial.hasPassword) next.password = t('mail.passwordRequired');
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.success) return;
    save.mutate(body);
  };

  return (
    <Card padding="md">
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <SegmentedControl
          aria-label={t('mail.provider')}
          fullWidth
          value={preset}
          onValueChange={(v) => {
            choose(v === 'gmail' ? 'gmail' : v === 'other' ? 'other' : 'cpanel');
          }}
          items={[
            { value: 'cpanel', label: t('mail.presetCpanel') },
            { value: 'gmail', label: 'Gmail' },
            { value: 'other', label: t('mail.presetOther') },
          ]}
        />
        <p className="text-sm text-2">{t(`mail.help.${preset}`)}</p>
        <Input
          label={t('mail.user')}
          type="email"
          inputMode="email"
          value={user}
          onChange={(e) => {
            setUser(e.target.value);
          }}
          placeholder={preset === 'gmail' ? 'ism@gmail.com' : 'noreply@barff.uz'}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={254}
          error={errors.user}
          required
        />
        <PasswordInput
          label={t(preset === 'gmail' ? 'mail.appPassword' : 'mail.password')}
          hint={initial.hasPassword ? t('mail.passwordKeep') : undefined}
          showLabel={t('auth.showPassword')}
          hideLabel={t('auth.hidePassword')}
          autoComplete="new-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
          }}
          maxLength={256}
          error={errors.password}
        />
        {preset === 'other' ? (
          <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
            <Input
              label={t('mail.host')}
              value={host}
              onChange={(e) => {
                setHost(e.target.value);
              }}
              placeholder="mail.example.com"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              error={errors.host}
              required
            />
            <Input
              label={t('mail.port')}
              inputMode="numeric"
              value={port}
              onChange={(e) => {
                setPort(e.target.value.replace(/\D/g, '').slice(0, 5));
              }}
              error={errors.port}
              required
            />
          </div>
        ) : (
          <Input
            label={t('mail.host')}
            value={host}
            onChange={(e) => {
              setHost(e.target.value);
            }}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            hint={t('mail.hostHint', { port })}
            error={errors.host}
            required
          />
        )}
        {preset === 'other' ? (
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
            <span className="text-[15px] font-medium">{t('mail.ssl')}</span>
            <Switch aria-label={t('mail.ssl')} checked={secure} onCheckedChange={setSecure} />
          </label>
        ) : null}
        <Input
          label={t('mail.fromName')}
          value={fromName}
          onChange={(e) => {
            setFromName(e.target.value);
          }}
          maxLength={60}
        />
        {formError ? (
          <p
            role="alert"
            className="rounded-md bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger"
          >
            {formError}
          </p>
        ) : null}
        <Button type="submit" size="lg" fullWidth loading={save.isPending}>
          {t('mail.save')}
        </Button>
      </form>
    </Card>
  );
}

function TestCard() {
  const { t } = useTranslation();
  const session = useSession();
  const { user } = useAuth();
  const [to, setTo] = useState(user?.email ?? '');
  const [error, setError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: (email: string) =>
      session.request('/admin/mail/test', okSchema, { method: 'POST', body: { to: email } }),
    onSuccess: () => {
      toast.success(t('mail.testSent'));
    },
    onError: (e) => {
      setError(errorMessage(t, e));
    },
  });
  return (
    <Card padding="md">
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = emailSchema.safeParse(to);
          if (!parsed.success) {
            setError(t('profile.emailInvalid'));
            return;
          }
          setError(null);
          send.mutate(parsed.data);
        }}
      >
        <p className="font-semibold">{t('mail.testTitle')}</p>
        <p className="text-sm text-2">{t('mail.testText')}</p>
        <Input
          label={t('profile.email')}
          type="email"
          inputMode="email"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
          }}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={254}
          error={error ?? undefined}
        />
        <Button type="submit" variant="secondary" fullWidth loading={send.isPending}>
          {t('mail.testSend')}
        </Button>
      </form>
    </Card>
  );
}
