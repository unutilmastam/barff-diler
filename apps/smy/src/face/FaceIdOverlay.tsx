import { Button } from '@barff/ui';
import { useTranslation } from 'react-i18next';
import { SmyMark } from './SmyMark';
import '../smy.css';

export type FacePhase = 'scan' | 'process' | 'ok' | 'burst' | 'fail';

const CORNERS = [
  'M6 26V12a6 6 0 0 1 6-6h14',
  'M150 6h14a6 6 0 0 1 6 6v14',
  'M170 150v14a6 6 0 0 1-6 6h-14',
  'M26 170H12a6 6 0 0 1-6-6v-14',
];

/** Yuz chizig'i (bosh, ko'zlar, burun, lab) — Face ID belgisiga o'xshash. */
function FaceLines({ dim }: { dim?: boolean }) {
  return (
    <g
      fill="none"
      stroke="var(--smy-face)"
      strokeWidth="4"
      strokeLinecap="round"
      opacity={dim ? 0.35 : 1}
    >
      <path d="M70 70v10M106 70v10" />
      <path d="M88 72v22h-6" />
      <path d="M70 112c10 9 26 9 36 0" />
    </g>
  );
}

/**
 * B98: Face ID animatsiyasi (mijoz videosi bo'yicha): skaner → tekshiruv halqasi → "Ochildi"
 * → logotip ilovaga "otiladi". iPhone'ning o'z Face ID oynasi shu fon ustida chiqadi.
 */
export function FaceIdOverlay({
  phase,
  message,
  onRetry,
  onPassword,
}: {
  phase: FacePhase;
  message?: string | null;
  onRetry?: () => void;
  onPassword?: () => void;
}) {
  const { t } = useTranslation();
  const label =
    phase === 'scan'
      ? t('smy.ui.scanning')
      : phase === 'process'
        ? t('smy.ui.processing')
        : phase === 'fail'
          ? (message ?? t('smy.ui.faceFail'))
          : t('smy.ui.unlocked');
  const ok = phase === 'ok' || phase === 'burst';
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('smy.ui.faceId')}
      className="fixed inset-0 z-50 flex items-center justify-center bg-(--overlay) px-6 backdrop-blur-md"
    >
      {phase === 'burst' ? (
        <SmyMark className="smy-burst size-24" />
      ) : (
        <div
          className={`smy-card smy-pop flex w-full max-w-xs flex-col items-center gap-5 rounded-[28px] px-6 py-8 ${phase === 'fail' ? 'smy-shake' : ''}`}
        >
          <div className="smy-face-box">
            {phase === 'scan' ? (
              <>
                <span className="smy-face-mesh" aria-hidden />
                <span className="smy-scanline" aria-hidden />
              </>
            ) : null}
            <svg viewBox="0 0 176 176" className="absolute inset-0 size-full" aria-hidden>
              <g fill="none" strokeWidth="5" strokeLinecap="round" className="smy-bracket">
                {CORNERS.map((d) => (
                  <path
                    key={d}
                    d={d}
                    stroke={phase === 'fail' ? 'var(--danger)' : 'var(--smy-neon)'}
                  />
                ))}
              </g>
              {phase === 'process' ? (
                <>
                  <circle
                    cx="88"
                    cy="88"
                    r="56"
                    fill="none"
                    stroke="var(--border-strong)"
                    strokeWidth="5"
                  />
                  <circle
                    cx="88"
                    cy="88"
                    r="56"
                    fill="none"
                    stroke="var(--smy-neon)"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray="90 262"
                    className="smy-spin"
                  />
                  <FaceLines dim />
                </>
              ) : ok ? (
                <>
                  <circle
                    cx="88"
                    cy="88"
                    r="56"
                    fill="var(--smy-neon-soft)"
                    stroke="var(--smy-neon)"
                    strokeWidth="5"
                  />
                  <path
                    d="M64 90l16 16 32-34"
                    fill="none"
                    stroke="var(--smy-neon)"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="smy-draw"
                  />
                </>
              ) : (
                <FaceLines />
              )}
            </svg>
          </div>
          <p
            aria-live="polite"
            className={`text-center text-lg font-semibold ${phase === 'fail' ? 'text-danger' : ok ? 'smy-glow-text' : 'text-1'}`}
          >
            {label}
          </p>
          {phase === 'fail' ? (
            <div className="flex w-full flex-col gap-2">
              {onRetry ? (
                <Button fullWidth onClick={onRetry}>
                  {t('smy.ui.retry')}
                </Button>
              ) : null}
              {onPassword ? (
                <Button fullWidth variant="secondary" onClick={onPassword}>
                  {t('smy.ui.usePassword')}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
