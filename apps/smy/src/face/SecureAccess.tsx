import { errorMessage } from '@barff/core';
import type { AuthTokenResponse } from '@barff/shared';
import { cn } from '@barff/ui';
import { KeyRound, ScanFace } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isCancel, loginWithFaceId, prepareFaceIdLogin } from './passkey';
import { sfxBoot, sfxDenied, sfxGranted, sfxLine, sfxProcess, sfxScan, unlockAudio } from './sfx';
import '../smy.css';

export type AccessPhase = 'idle' | 'scan' | 'process' | 'granted' | 'denied';

const wait = (ms: number) =>
  new Promise<void>((r) => {
    setTimeout(r, ms);
  });
const quick = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Brauzer bosishsiz Face ID'ni rad etsa — darhol (≤ 700 ms) keladi: "teging" holati. */
const GESTURE_BLOCK_MS = 700;

type LineState = 'ok' | 'wait' | 'err';
interface Line {
  key: string;
  state: LineState;
  text: string;
}

function FaceGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <path d="M6 18V12a6 6 0 0 1 6-6h6M46 6h6a6 6 0 0 1 6 6v6M58 46v6a6 6 0 0 1-6 6h-6M18 58h-6a6 6 0 0 1-6-6v-6" />
      <path d="M23 24v5M41 24v5M32 26v12h-3M24 44c4.5 4 11.5 4 16 0" />
    </svg>
  );
}

function Scanner({ phase }: { phase: AccessPhase }) {
  const ok = phase === 'granted';
  const bad = phase === 'denied';
  const ring = ok ? 'var(--smy-ok)' : bad ? 'var(--danger)' : 'var(--smy-neon)';
  return (
    <div className={cn('smy-scanner', bad && 'smy-shake')}>
      <svg viewBox="0 0 240 240" className="absolute inset-0 size-full" aria-hidden>
        <circle cx="120" cy="120" r="112" fill="none" stroke="var(--smy-track)" strokeWidth="3" />
        {/* Tashqi o'lchov chiziqlari. */}
        <circle
          cx="120"
          cy="120"
          r="118"
          fill="none"
          stroke="var(--border-strong)"
          strokeWidth="2"
          strokeDasharray="2 9"
        />
        {ok || bad ? (
          <circle cx="120" cy="120" r="112" fill="none" stroke={ring} strokeWidth="3" />
        ) : phase === 'idle' ? null : (
          <circle
            cx="120"
            cy="120"
            r="112"
            fill="none"
            stroke={ring}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={phase === 'process' ? '90 614' : '200 504'}
            className={phase === 'process' ? 'smy-spin-fast' : 'smy-spin'}
          />
        )}
      </svg>
      <div className="smy-scan-box">
        {phase === 'scan' ? (
          <>
            <span className="smy-scan-mesh" aria-hidden />
            <span className="smy-scanline" aria-hidden />
          </>
        ) : null}
        {ok ? (
          <svg viewBox="0 0 64 64" className="size-24" aria-hidden>
            <path
              d="M16 33l11 11 22-24"
              fill="none"
              stroke="var(--smy-ok)"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="smy-draw"
            />
          </svg>
        ) : (
          <FaceGlyph
            className={cn(
              'size-24',
              bad ? 'text-danger' : 'text-(--smy-neon)',
              phase === 'process' && 'opacity-40',
            )}
          />
        )}
      </div>
    </div>
  );
}

function Steps({ phase }: { phase: AccessPhase }) {
  const { t } = useTranslation();
  const at = phase === 'granted' ? 2 : phase === 'process' ? 1 : 0;
  const steps = [
    { label: t('smy.ui.con.stepScan'), dot: 'bg-(--smy-neon)' },
    { label: t('smy.ui.con.stepVerify'), dot: 'bg-(--smy-cyan)' },
    { label: t('smy.ui.con.stepOpen'), dot: 'bg-(--smy-ok)' },
  ];
  return (
    <ol className="grid w-full grid-cols-3 gap-2">
      {steps.map((s, i) => {
        const active = i === at && phase !== 'idle' && phase !== 'denied';
        const done = i < at;
        return (
          <li
            key={s.label}
            aria-current={active ? 'step' : undefined}
            className={cn(
              'flex flex-col items-center gap-1.5 rounded-xl border bg-(--smy-term) px-1 py-2.5',
              active ? 'border-(--smy-neon)' : 'border-(--border)',
            )}
          >
            <span
              className={cn('size-2.5 rounded-full', s.dot, !active && !done && 'opacity-40')}
            />
            <span className={cn('text-xs font-medium', active || done ? 'text-1' : 'text-3')}>
              {s.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * B99: "Maxfiy tizimga kirish" konsoli — Face ID avtomatik so'raladi, ekranda konsol jurnali,
 * skaner, ovozlar; "Ruxsat berildi" dan keyin `onGranted` (sessiya qo'llanadi). Kirish oynasida
 * ham, ilova ochilganda qulf sifatida ham shu ekran.
 */
export function SecureAccess({
  title,
  subtitle,
  auto = true,
  onGranted,
  onPassword,
  passwordLabel,
}: {
  title: string;
  subtitle: string;
  auto?: boolean;
  onGranted: (res: AuthTokenResponse) => void | Promise<void>;
  onPassword: () => void;
  passwordLabel?: string;
}) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<AccessPhase>('idle');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const busy = useRef(false);
  const stopScan = useRef<(() => void) | null>(null);

  const run = useCallback(
    async (fromTap: boolean) => {
      if (busy.current) return;
      busy.current = true;
      if (fromTap) unlockAudio();
      setError(null);
      setPhase('scan');
      stopScan.current = sfxScan();
      const started = performance.now();
      try {
        const res = await loginWithFaceId();
        stopScan.current();
        setPhase('process');
        sfxProcess();
        await wait(quick() ? 80 : 650);
        setPhase('granted');
        sfxGranted();
        await wait(quick() ? 200 : 1150);
        setLeaving(true);
        await wait(quick() ? 0 : 380);
        await onGranted(res);
      } catch (e) {
        stopScan.current();
        // Bosishsiz chaqiruvni Safari darhol rad etadi — jim "teging" holatiga qaytamiz.
        if (!fromTap && isCancel(e) && performance.now() - started < GESTURE_BLOCK_MS) {
          setPhase('idle');
        } else {
          setError(isCancel(e) ? t('smy.ui.faceCancel') : errorMessage(t, e));
          setPhase('denied');
          sfxDenied();
        }
        void prepareFaceIdLogin().catch(() => undefined);
      } finally {
        busy.current = false;
      }
    },
    [onGranted, t],
  );

  useEffect(() => {
    let alive = true;
    sfxBoot();
    void prepareFaceIdLogin()
      .then(() => {
        if (!alive) return;
        setReady(true);
        sfxLine();
        if (auto) void run(false);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setError(errorMessage(t, e));
        setPhase('denied');
      });
    return () => {
      alive = false;
      stopScan.current?.();
    };
    // Faqat ochilganda bir marta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const host = typeof window === 'undefined' ? '' : window.location.host;
  const lines: Line[] = [
    { key: 'tls', state: 'ok', text: t('smy.ui.con.bootTls') },
    {
      key: 'srv',
      state: ready ? 'ok' : 'wait',
      text: t('smy.ui.con.bootServer', { host }),
    },
  ];
  if (ready) lines.push({ key: 'key', state: 'ok', text: t('smy.ui.con.bootKey') });
  if (ready && (phase === 'idle' || phase === 'scan')) {
    lines.push({ key: 'wait', state: 'wait', text: t('smy.ui.con.bootWait') });
  }
  if (phase === 'process' || phase === 'granted') {
    lines.push({ key: 'face', state: 'ok', text: t('smy.ui.con.bootFace') });
    lines.push({
      key: 'sess',
      state: phase === 'granted' ? 'ok' : 'wait',
      text: t('smy.ui.con.bootSession'),
    });
  }
  if (phase === 'denied') lines.push({ key: 'err', state: 'err', text: t('smy.ui.con.denied') });

  const heading =
    phase === 'scan'
      ? t('smy.ui.scanning')
      : phase === 'process'
        ? t('smy.ui.processing')
        : phase === 'granted'
          ? t('smy.ui.con.granted')
          : phase === 'denied'
            ? t('smy.ui.con.denied')
            : title;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('smy.ui.con.secure')}
      className={cn(
        'smy-backdrop fixed inset-0 z-50 flex justify-center overflow-y-auto overflow-x-clip',
        leaving && 'smy-exit',
      )}
    >
      <div className="flex min-h-full w-full max-w-sm flex-col gap-6 px-5 pt-[max(env(safe-area-inset-top),1.25rem)] pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <div className="smy-mono flex items-center justify-between pt-3 text-xs text-3">
          <span className="flex items-center gap-2">
            <span aria-hidden className="size-2 rounded-xs bg-(--smy-neon)" />
            smy-control
          </span>
          <span>{t('smy.ui.con.secure').toLowerCase()}</span>
        </div>

        <div className="smy-term rounded-xl px-4 py-3 text-xs leading-6" aria-live="polite">
          {lines.map((l) => (
            <div key={l.key} className="smy-line flex gap-2">
              <span
                className={cn(
                  'shrink-0',
                  l.state === 'ok'
                    ? 'text-(--smy-ok)'
                    : l.state === 'err'
                      ? 'text-danger'
                      : 'text-(--smy-neon)',
                )}
              >
                {l.state === 'ok' ? '[ OK ]' : l.state === 'err' ? '[FAIL]' : '[ .. ]'}
              </span>
              <span className={cn('min-w-0 truncate', l.state === 'wait' ? 'text-1' : 'text-2')}>
                {l.text}
                {l.state === 'wait' ? (
                  <span aria-hidden className="smy-caret text-(--smy-neon)">
                    {' '}
                    ▌
                  </span>
                ) : null}
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-col items-center gap-5">
          <Scanner phase={phase} />
          <div className="flex flex-col items-center gap-2 text-center">
            <h1
              className={cn(
                'text-2xl font-bold',
                phase === 'granted' && 'smy-granted smy-mono text-(--smy-ok) uppercase',
                phase === 'denied' && 'text-danger',
              )}
            >
              {heading}
            </h1>
            <p className="max-w-72 text-sm text-3">
              {phase === 'denied' && error ? error : subtitle}
            </p>
          </div>
        </div>

        <Steps phase={phase} />

        <div className="mt-auto flex flex-col gap-3">
          {phase === 'idle' || phase === 'denied' ? (
            <button
              type="button"
              disabled={!ready}
              onClick={() => void run(true)}
              className="flex h-14 items-center justify-center gap-2.5 rounded-2xl bg-(--primary) text-base font-semibold text-(--on-primary) transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--primary) disabled:opacity-50"
            >
              <ScanFace aria-hidden className="size-6" />
              {phase === 'denied' ? t('smy.ui.retry') : t('smy.ui.con.tapToScan')}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onPassword}
            disabled={phase === 'granted'}
            className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-(--border-strong) bg-(--surface) text-sm font-medium text-1 focus-visible:outline-2 focus-visible:outline-(--primary) disabled:opacity-50"
          >
            <KeyRound aria-hidden className="size-4 text-3" />
            {passwordLabel ?? t('smy.ui.con.passwordLogin')}
          </button>
          <p className="smy-mono flex justify-between text-xs text-3">
            <span>{t('smy.ui.con.onlyStaff')}</span>
            <span>{t('smy.ui.con.encrypted')}</span>
          </p>
        </div>
      </div>
    </div>
  );
}
