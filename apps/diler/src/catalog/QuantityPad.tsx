import { Button, Sheet, cn, haptic } from '@barff/ui';
import { Delete } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { maxShown, type QtyUnit } from '../cart/store';

const QUICK = [10, 20, 50] as const;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export interface QuantityPadProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Mahsulot nomi (sarlavha). */
  name: string;
  /** Joriy son — tanlangan birlikda (blok yoki dona). */
  value: number;
  /** Hisob birligi; dona rejimida chegarani hisoblash uchun blokdagi dona soni. */
  unit?: QtyUnit;
  packSize?: number;
  /** Yangi miqdor (0 — savatdan olib tashlash). */
  onSubmit: (value: number) => void;
}

/**
 * Katta raqamli klaviatura (docs/13 §3): kalkulyator ko'rinishi, bir bosishda 10/20/50.
 * Telefon klaviaturasi ochilmaydi — tugmalar 56px, bir qo'lda bosiladi.
 */
export function QuantityPad({
  open,
  onOpenChange,
  name,
  value,
  unit = 'PACK',
  packSize = 1,
  onSubmit,
}: QuantityPadProps) {
  const { t } = useTranslation();
  const max = maxShown(packSize, unit);
  const pieces = unit === 'PIECE';
  // Ochilganda birinchi bosilgan raqam eski qiymatni almashtiradi (kalkulyatordagidek).
  const [draft, setDraft] = useState({ text: String(value), fresh: true });
  const num = Number(draft.text || '0');
  const over = num > max;

  const press = (d: string) => {
    haptic();
    setDraft((prev) => {
      const base = prev.fresh ? '' : prev.text;
      const next = (base + d).replace(/^0+(?=\d)/, '');
      return { text: next.slice(0, pieces ? 5 : 4), fresh: false };
    });
  };
  const back = () => {
    haptic();
    setDraft((prev) => ({ text: prev.fresh ? '' : prev.text.slice(0, -1), fresh: false }));
  };
  const submit = (v: number) => {
    onSubmit(Math.min(max, v));
    onOpenChange(false);
  };

  const key =
    'h-14 rounded-lg bg-surface-2 font-display text-2xl font-bold text-1 transition-transform duration-(--dur-fast) active:scale-95 hover:bg-surface-3 focus-visible:shadow-ring focus-visible:outline-none cursor-pointer';

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={pieces ? t('catalog.padTitlePieces', { name }) : t('catalog.padTitle', { name })}
      side="bottom"
    >
      <div className="flex flex-col gap-3">
        <output
          aria-live="polite"
          className={cn(
            'rounded-lg bg-surface-2 px-4 py-3 text-right font-display text-4xl font-bold tabular-nums',
            draft.fresh && 'text-3',
            over && 'text-danger',
          )}
        >
          {draft.text || '0'}
        </output>
        {over ? (
          <p role="alert" className="text-sm text-danger">
            {pieces
              ? t('catalog.padMaxPieces', { count: max })
              : t('catalog.padMax', { count: max })}
          </p>
        ) : null}
        <div role="group" aria-label={t('catalog.padQuick')} className="grid grid-cols-3 gap-2">
          {QUICK.map((q) => (
            <button
              key={q}
              type="button"
              className={cn(key, 'h-12 bg-primary-soft text-xl text-primary hover:bg-primary-soft')}
              onClick={() => {
                haptic();
                submit(q);
              }}
            >
              {q}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {KEYS.map((k) => (
            <button
              key={k}
              type="button"
              className={key}
              onClick={() => {
                press(k);
              }}
            >
              {k}
            </button>
          ))}
          <button
            type="button"
            className={cn(key, 'text-base')}
            onClick={() => {
              haptic();
              setDraft({ text: '', fresh: false });
            }}
          >
            {t('catalog.padClear')}
          </button>
          <button
            type="button"
            className={key}
            onClick={() => {
              press('0');
            }}
          >
            0
          </button>
          <button
            type="button"
            aria-label={t('catalog.padBackspace')}
            className={cn(key, 'grid place-items-center')}
            onClick={back}
          >
            <Delete aria-hidden className="size-6" />
          </button>
        </div>
        <Button
          size="lg"
          fullWidth
          disabled={over}
          onClick={() => {
            submit(num);
          }}
        >
          {t('catalog.padDone')}
        </Button>
      </div>
    </Sheet>
  );
}
