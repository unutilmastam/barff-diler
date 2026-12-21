import { errorMessage, http, useSession } from '@barff/core';
import {
  authTokenResponseSchema,
  parseLoginIdentifier,
  toE164UzPhone,
  type AuthTokenResponse,
} from '@barff/shared';
import { Button, Input, PasswordInput, PhoneInput } from '@barff/ui';
import { Lock, ScanFace, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FaceIdOverlay, type FacePhase } from '../face/FaceIdOverlay';
import {
  faceIdOnDevice,
  faceIdSupported,
  isCancel,
  loginWithFaceId,
  prepareFaceIdLogin,
} from '../face/passkey';
import { SmyMark } from '../face/SmyMark';
import '../smy.css';

const wait = (ms: number) =>
  new Promise<void>((r) => {
    setTimeout(r, ms);
  });

const reducedMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Mode = 'phone' | 'login';

/**
 * B98: SMY Control'ning o'z kirish oynasi — BARFF ilovalaridan farqli: qora fon, neon panjara,
 * "Smart Management System", Face ID. Sessiya "Ochildi" animatsiyasidan keyin qo'llanadi
 * (aks holda marshrut darhol almashib, animatsiya uziladi).
 */
export function SmyLoginPage() {
  const { t } = useTranslation();
  const session = useSession();
  const [mode, setMode] = useState<Mode>('phone');
  const [phone, setPhone] = useState('');
  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ ident?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [errorTick, setErrorTick] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [faceReady, setFaceReady] = useState(false);
  const [phase, setPhase] = useState<FacePhase | null>(null);
  const [faceError, setFaceError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    if (faceIdOnDevice()) {
      void faceIdSupported().then((ok) => {
        if (!alive) return;
        setFaceReady(ok);
        if (ok) void prepareFaceIdLogin().catch(() => undefined);
      });
    }
    return () => {
      alive = false;
    };
  }, []);

  /** "Ochildi" → logotip → ilova. */
  const unlock = async (res: AuthTokenResponse) => {
    const quick = reducedMotion();
    setPhase('ok');
    await wait(quick ? 250 : 950);
    if (!quick) {
      setPhase('burst');
      await wait(650);
    }
    session.apply(res);
  };

  const faceLogin = async () => {
    setFaceError(null);
    setPhase('scan');
    try {
      const res = await loginWithFaceId();
      setPhase('process');
      await wait(reducedMotion() ? 100 : 700);
      await unlock(res);
    } catch (e) {
      setFaceError(isCancel(e) ? t('smy.ui.faceCancel') : errorMessage(t, e));
      setPhase('fail');
      void prepareFaceIdLogin().catch(() => undefined);
    }
  };

  const onSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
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
      await unlock(res);
    } catch (err) {
      setFormError(errorMessage(t, err));
      setErrorTick((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="smy-backdrop relative flex min-h-dvh overflow-x-clip flex-col items-center justify-center px-5 pt-[max(env(safe-area-inset-top),1.5rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      <div className="flex w-full max-w-sm flex-col gap-7">
        <header className="flex flex-col items-center gap-3 text-center">
          <SmyMark className="size-20" />
          <div className="flex flex-col gap-1">
            <h1 className="smy-halo text-3xl font-bold tracking-tight text-1">
              SMY <span className="smy-glow-flat">Control</span>
            </h1>
            <p className="text-xs font-semibold tracking-[0.28em] text-3 uppercase">
              {t('smy.ui.brandTag')}
            </p>
          </div>
        </header>

        <section className="smy-card flex flex-col gap-5 rounded-[28px] p-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-semibold text-1">{t('smy.ui.loginTitle')}</h2>
            <p className="text-sm text-3">{t('smy.ui.loginSubtitle')}</p>
          </div>

          {faceReady ? (
            <>
              <Button
                size="lg"
                fullWidth
                iconLeft={<ScanFace aria-hidden />}
                onClick={() => void faceLogin()}
                className="shadow-(--smy-glow)"
              >
                {t('smy.ui.faceId')}
              </Button>
              <div className="flex items-center gap-3 text-xs text-3" aria-hidden>
                <span className="h-px flex-1 bg-(--border)" />
                {t('smy.ui.or')}
                <span className="h-px flex-1 bg-(--border)" />
              </div>
            </>
          ) : null}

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
              variant={faceReady ? 'secondary' : 'primary'}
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

        <p className="flex items-center justify-center gap-2 text-xs text-3">
          <ShieldCheck aria-hidden className="size-4 text-(--smy-neon)" />
          {t('smy.ui.secure')} · SMY TECHNOLOGY
        </p>
      </div>

      {phase ? (
        <FaceIdOverlay
          phase={phase}
          message={faceError}
          onRetry={() => void faceLogin()}
          onPassword={() => {
            setPhase(null);
          }}
        />
      ) : null}
    </main>
  );
}
