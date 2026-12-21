import { errorMessage, http, useSession } from '@barff/core';
import {
  authTokenResponseSchema,
  parseLoginIdentifier,
  toE164UzPhone,
  type AuthTokenResponse,
} from '@barff/shared';
import { Button, Input, PasswordInput, PhoneInput } from '@barff/ui';
import { Lock, ScanFace } from 'lucide-react';
import { useEffect, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { lockStore } from '../face/lock';
import { faceIdOnDevice, faceIdSupported } from '../face/passkey';
import { SecureAccess } from '../face/SecureAccess';
import { sfxGranted, unlockAudio } from '../face/sfx';
import '../smy.css';

type Mode = 'phone' | 'login';

function FaceTile() {
  return (
    <div className="flex size-24 items-center justify-center rounded-[1.75rem] border border-(--border-strong) bg-(--surface)">
      <svg
        viewBox="0 0 64 64"
        fill="none"
        stroke="var(--smy-neon)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        className="size-14"
      >
        <path d="M6 18V12a6 6 0 0 1 6-6h6M46 6h6a6 6 0 0 1 6 6v6M58 46v6a6 6 0 0 1-6 6h-6M18 58h-6a6 6 0 0 1-6-6v-6" />
        <path d="M23 24v5M41 24v5M32 26v12h-3M24 44c4.5 4 11.5 4 16 0" />
      </svg>
    </div>
  );
}

/**
 * B99: SMY Control kirish oynasi — operatsion konsol. Shu qurilmada Face ID yoqilgan bo'lsa,
 * ochilishi bilan "maxfiy tizim" skaneri avtomatik ishga tushadi; aks holda login va parol.
 */
export function SmyLoginPage() {
  const { t } = useTranslation();
  const session = useSession();
  const [view, setView] = useState<'face' | 'form'>(() => (faceIdOnDevice() ? 'face' : 'form'));
  const [faceReady, setFaceReady] = useState(false);
  const [mode, setMode] = useState<Mode>('phone');
  const [phone, setPhone] = useState('');
  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ ident?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [errorTick, setErrorTick] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let alive = true;
    if (faceIdOnDevice()) {
      void faceIdSupported().then((ok) => {
        if (!alive) return;
        setFaceReady(ok);
        if (!ok) setView('form');
      });
    }
    return () => {
      alive = false;
    };
  }, []);

  /** Hozirgina kirgan foydalanuvchi qulf ekranini qayta ko'rmaydi. */
  const enter = (res: AuthTokenResponse) => {
    lockStore.unlock();
    session.apply(res);
  };

  const onSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    unlockAudio();
    setFormError(null);
    const ident = mode === 'phone' ? toE164UzPhone(phone) : loginName.trim();
    const next: typeof errors = {};
    if (!ident) next.ident = t(mode === 'phone' ? 'auth.phoneRequired' : 'auth.loginRequired');
    else if (mode === 'login' && !parseLoginIdentifier(ident)) next.ident = t('auth.invalid');
    if (!password) next.password = t('auth.passwordRequired');
    setErrors(next);
    if (!ident || Object.keys(next).length > 0) return;
    setSubmitting(true);
    try {
      const res = await http('/auth/login', authTokenResponseSchema, {
        method: 'POST',
        body: { login: ident, password, app: 'smy' },
      });
      if (res.user.role !== 'VENDOR') {
        setFormError(t('auth.invalid'));
        setErrorTick((n) => n + 1);
        return;
      }
      sfxGranted();
      enter(res);
    } catch (err) {
      setFormError(errorMessage(t, err));
      setErrorTick((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  if (view === 'face') {
    return (
      <SecureAccess
        title="SMY Control"
        subtitle={t('smy.ui.con.privacy')}
        onGranted={enter}
        onPassword={() => {
          setView('form');
        }}
      />
    );
  }

  return (
    <main className="smy-backdrop flex min-h-dvh justify-center overflow-x-clip px-5 pt-[max(env(safe-area-inset-top),1.25rem)] pb-[max(env(safe-area-inset-bottom),1.25rem)]">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="smy-mono flex items-center justify-between pt-3 text-xs text-3">
          <span className="flex items-center gap-2">
            <span aria-hidden className="size-2 rounded-xs bg-(--smy-neon)" />
            smy-control
          </span>
          <span>{t('smy.ui.con.tag').toLowerCase()}</span>
        </div>

        <div className="smy-term rounded-xl px-4 py-3 text-xs leading-6">
          <div>
            <span className="text-(--smy-ok)">[ OK ]</span>{' '}
            <span className="text-2">{t('smy.ui.con.bootTls')}</span>
          </div>
          <div>
            <span className="text-(--smy-ok)">[ OK ]</span>{' '}
            <span className="text-2">
              {t('smy.ui.con.bootServer', { host: window.location.host })}
            </span>
          </div>
          <div>
            <span className="text-(--smy-neon)">[ .. ]</span>{' '}
            <span className="text-1">{t('smy.ui.con.bootWait')}</span>
            <span aria-hidden className="smy-caret text-(--smy-neon)">
              {' '}
              ▌
            </span>
          </div>
        </div>

        <header className="flex flex-col items-center gap-4 text-center">
          <FaceTile />
          <div className="flex flex-col gap-1.5">
            <h1 className="text-3xl font-bold tracking-tight text-1">SMY Control</h1>
            <p className="smy-mono text-xs tracking-[0.18em] text-3 uppercase">
              {t('smy.ui.con.tag')}
            </p>
          </div>
        </header>

        <section className="smy-card flex flex-col gap-4 rounded-2xl p-5">
          <form noValidate onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
            {mode === 'phone' ? (
              <PhoneInput
                key="phone"
                label={t('auth.phone')}
                name="phone"
                value={phone}
                onValueChange={setPhone}
                error={errors.ident}
                autoComplete="username webauthn"
                required
              />
            ) : (
              <Input
                key="login"
                label={t('auth.login')}
                name="login"
                value={loginName}
                onChange={(e) => {
                  setLoginName(e.target.value);
                }}
                error={errors.ident}
                autoComplete="username webauthn"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={32}
                required
              />
            )}
            <PasswordInput
              label={t('auth.password')}
              showLabel={t('auth.showPassword')}
              hideLabel={t('auth.hidePassword')}
              autoComplete="current-password"
              required
              name="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
              }}
              error={errors.password}
            />
            {formError ? (
              <p
                key={errorTick}
                role="alert"
                className="rounded-md border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger motion-safe:animate-shake"
              >
                {formError}
              </p>
            ) : null}
            <Button
              type="submit"
              size="lg"
              fullWidth
              loading={submitting}
              iconLeft={<Lock aria-hidden />}
            >
              {t('smy.ui.submit')}
            </Button>
            <button
              type="button"
              className="mx-auto inline-flex min-h-11 items-center px-2 text-sm font-semibold text-(--link) underline-offset-2 hover:underline"
              onClick={() => {
                setMode((m) => (m === 'phone' ? 'login' : 'phone'));
                setErrors({});
              }}
            >
              {mode === 'phone' ? t('auth.modeLogin') : t('auth.modePhone')}
            </button>
          </form>
        </section>

        {faceReady ? (
          <button
            type="button"
            onClick={() => {
              unlockAudio();
              setView('face');
            }}
            className="flex h-14 items-center justify-center gap-2.5 rounded-2xl border border-(--smy-neon-line) bg-(--smy-neon-soft) text-base font-semibold text-(--smy-neon) focus-visible:outline-2 focus-visible:outline-(--primary)"
          >
            <ScanFace aria-hidden className="size-6" />
            {t('smy.ui.faceId')}
          </button>
        ) : null}

        <p className="smy-mono mt-auto flex justify-between text-xs text-3">
          <span>{t('smy.ui.con.onlyStaff')}</span>
          <span>{t('smy.ui.con.encrypted')}</span>
        </p>
      </div>
    </main>
  );
}
