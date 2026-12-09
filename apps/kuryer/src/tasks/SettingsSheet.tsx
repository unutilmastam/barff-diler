import type { NavProvider } from '@barff/ui';
import { SegmentedControl, Sheet } from '@barff/ui';
import { MapPinned } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NAV_PROVIDERS, navProvider, setNavProvider, setSoundEnabled, soundEnabled } from './api';
import { unlockSound } from './sound';

/** Kuryer qurilma sozlamalari: navigator (docs/01 §7) va ovoz. */
export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [nav, setNav] = useState<NavProvider>(navProvider);
  const [sound, setSound] = useState(soundEnabled);
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      side="bottom"
      title={t('courier.settings.title')}
    >
      <div className="flex flex-col gap-5 pb-4">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-1">{t('courier.settings.navigator')}</p>
          <div
            role="radiogroup"
            aria-label={t('courier.settings.navigator')}
            className="grid gap-2"
          >
            {NAV_PROVIDERS.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={nav === p}
                onClick={() => {
                  setNav(p);
                  setNavProvider(p);
                }}
                className={
                  nav === p
                    ? 'min-h-12 rounded-lg border-2 border-primary bg-primary-soft px-4 text-left font-semibold text-1 focus-visible:shadow-ring focus-visible:outline-none'
                    : 'min-h-12 rounded-lg border border-border bg-bg-elevated px-4 text-left text-1 focus-visible:shadow-ring focus-visible:outline-none'
                }
              >
                {t(`courier.settings.nav.${p}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-1">{t('courier.settings.sound')}</p>
          <SegmentedControl
            aria-label={t('courier.settings.sound')}
            fullWidth
            value={sound ? 'on' : 'off'}
            onValueChange={(v) => {
              const on = v === 'on';
              setSound(on);
              setSoundEnabled(on);
              if (on) unlockSound();
            }}
            items={[
              { value: 'on', label: t('courier.settings.soundOn') },
              { value: 'off', label: t('courier.settings.soundOff') },
            ]}
          />
        </div>
        <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-sm text-info">
          <MapPinned aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t('courier.settings.location')}
        </p>
      </div>
    </Sheet>
  );
}
