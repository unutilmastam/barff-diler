import { AuthLayout, Button, IconButton, buttonClass, cn } from '@barff/ui';
import { useNavigate } from '@tanstack/react-router';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Info,
  Share,
  Smartphone,
  SquarePlus,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppInfo } from '../auth/context';
import { useAppDefinition } from '../router/definition';
import { canPromptInstall, isIOS, isStandalone, promptInstall, subscribeInstall } from './env';

/**
 * /install (docs/08 §5): Android — "O'rnatish" tugmasi (beforeinstallprompt);
 * iPhone — 3 qadam rasm bilan (Ulashish → Bosh ekranga qo'shish → Qo'shish).
 */
export function InstallPage() {
  const { t } = useTranslation();
  const app = useAppInfo();
  const def = useAppDefinition();
  const navigate = useNavigate();
  const [canInstall, setCanInstall] = useState(canPromptInstall);
  const [installed, setInstalled] = useState(isStandalone);
  const ios = isIOS();

  useEffect(
    () =>
      subscribeInstall(() => {
        setCanInstall(canPromptInstall());
      }),
    [],
  );

  const iconSrc = `${app.base}icons/apple-touch-icon-180.png`;
  const apk = useApk(app.id, ios || installed);
  const back = () => {
    if (window.history.length > 1) window.history.back();
    else void navigate({ to: '/' });
  };

  return (
    <AuthLayout
      appName={app.name}
      appIcon={def.icon}
      tagline={def.tagline}
      title={t('pwa.pageTitle')}
      subtitle={t('pwa.pageSubtitle', { name: app.name })}
    >
      <div className="flex flex-col gap-4">
        <IconButton
          variant="secondary"
          label={t('common.back')}
          icon={<ArrowLeft aria-hidden />}
          onClick={back}
          className="self-start"
        />
        {installed ? (
          <p className="flex items-center gap-2 rounded-md bg-success-soft p-3 text-sm font-semibold text-success">
            <CheckCircle2 aria-hidden className="size-5 shrink-0" />
            {t('pwa.installed')}
          </p>
        ) : null}

        <section
          aria-labelledby="install-ios"
          className={cn('flex flex-col gap-3', !ios && 'order-2')}
        >
          <h2 id="install-ios" className="font-heading text-[17px] font-bold">
            {t('pwa.iphone')}
          </h2>
          <ol className="grid gap-2.5">
            <Step n={1} text={t('pwa.step1')}>
              <span className="flex w-full items-center justify-around px-2 text-3 [&_svg]:size-4">
                <ArrowLeft aria-hidden />
                <span className="grid size-8 place-items-center rounded-full bg-info-soft text-info ring-2 ring-info/40 [&_svg]:size-4.5">
                  <Share aria-hidden />
                </span>
                <SquarePlus aria-hidden className="opacity-0" />
              </span>
            </Step>
            <Step n={2} text={t('pwa.step2')}>
              <span className="flex w-full flex-col gap-1 px-2">
                <span className="h-1.5 w-2/3 rounded-full bg-surface-3" />
                <span className="flex items-center justify-between rounded-sm bg-info-soft px-1.5 py-1 text-[9px] font-semibold text-info ring-1 ring-info/40 [&_svg]:size-3.5">
                  <span className="truncate">{t('pwa.addToHome')}</span>
                  <SquarePlus aria-hidden />
                </span>
                <span className="h-1.5 w-1/2 rounded-full bg-surface-3" />
              </span>
            </Step>
            <Step n={3} text={t('pwa.step3')}>
              <span className="grid grid-cols-3 place-items-center gap-1.5 px-2">
                <span className="size-6 rounded-[7px] bg-surface-3" />
                <img
                  src={iconSrc}
                  alt=""
                  width={28}
                  height={28}
                  className="size-7 rounded-[8px] shadow-glow-green ring-2 ring-primary/50"
                />
                <span className="size-6 rounded-[7px] bg-surface-3" />
              </span>
            </Step>
          </ol>
          <p className="flex items-start gap-2 text-[13px] text-2">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t('pwa.safariOnly')}
          </p>
        </section>

        <section
          aria-labelledby="install-android"
          className={cn(
            'flex flex-col gap-3 rounded-lg border border-border/60 bg-surface-2/60 p-4',
            ios && 'order-2',
          )}
        >
          <h2 id="install-android" className="font-heading text-[17px] font-bold">
            {t('pwa.android')}
          </h2>
          <p className="text-sm text-2">{t('pwa.androidText')}</p>
          <Button
            size="lg"
            fullWidth
            disabled={!canInstall || installed}
            iconLeft={<Download aria-hidden />}
            onClick={() => {
              void promptInstall().then((ok) => {
                if (ok) setInstalled(true);
              });
            }}
          >
            {t('pwa.install')}
          </Button>
          {apk ? (
            <>
              <a
                href={apk}
                download
                className={buttonClass('secondary', 'lg', true)}
                data-apk={app.id}
              >
                <Smartphone aria-hidden className="size-5" />
                {t('pwa.apk')}
              </a>
              <p className="text-[13px] text-2">{t('pwa.apkHint')}</p>
            </>
          ) : null}
        </section>

        <p className="order-3 rounded-md bg-warning-soft p-3 text-[13px] font-medium text-warning">
          {t('pwa.relogin')}
        </p>
      </div>
    </AuthLayout>
  );
}

/**
 * B59: Android ilovasi (APK, TWA qobig'i) — serverda bo'lsa havola. Ichida sayt ochiladi:
 * saytga yangi versiya chiqsa ilova o'zi yangilanadi, APK qayta o'rnatilmaydi.
 */
function useApk(id: string, skip: boolean): string | null {
  const url = `/apk/barff-${id}.apk`;
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (skip) return;
    const ctrl = new AbortController();
    fetch(url, { method: 'HEAD', signal: ctrl.signal })
      .then((r) => {
        setOk(r.ok);
      })
      .catch(() => {
        setOk(false);
      });
    return () => {
      ctrl.abort();
    };
  }, [url, skip]);
  return ok && !skip ? url : null;
}

function Step({ n, text, children }: { n: number; text: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-lg border border-border/60 bg-surface p-2.5 shadow-sm">
      {/* Kichik telefon ekrani — qadam rasmi. */}
      <span
        aria-hidden
        className="flex h-16 w-24 shrink-0 items-center rounded-md border-2 border-border-strong bg-bg"
      >
        {children}
      </span>
      <span className="flex min-w-0 items-start gap-2 text-[14px] leading-snug">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-on-primary">
          {n}
        </span>
        {text}
      </span>
    </li>
  );
}
