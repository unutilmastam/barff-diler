import type { NavProvider } from '@barff/ui';
import { ChoiceList, Sheet, Switch } from '@barff/ui';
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
        <div className="flex flex-col gap-1.5">
          <p className="px-4 text-[13px] font-medium text-3">{t('courier.settings.navigator')}</p>
          <ChoiceList
            aria-label={t('courier.settings.navigator')}
            value={nav}
            onValueChange={(p) => {
              setNav(p);
              setNavProvider(p);
            }}
            items={NAV_PROVIDERS.map((p) => ({ value: p, label: t(`courier.settings.nav.${p}`) }))}
          />
        </div>
        <label className="flex min-h-13 cursor-pointer items-center justify-between gap-3 rounded-lg border border-border/70 bg-surface px-4 py-2">
          <span className="text-[15px] font-medium text-1">{t('courier.settings.sound')}</span>
          <Switch
            aria-label={t('courier.settings.sound')}
            checked={sound}
            onCheckedChange={(on) => {
              setSound(on);
              setSoundEnabled(on);
              if (on) unlockSound();
            }}
          />
        </label>
        <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-sm text-info">
          <MapPinned aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t('courier.settings.location')}
        </p>
      </div>
    </Sheet>
  );
}
