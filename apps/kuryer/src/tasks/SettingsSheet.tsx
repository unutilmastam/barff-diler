import { Sheet, Switch } from '@barff/ui';
import { MapPinned } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setSoundEnabled, soundEnabled } from './api';
import { unlockSound } from './sound';

/** Kuryer qurilma sozlamalari: ovoz. Yo'l — faqat Yandex Navigator (B26, docs/16 R20). */
export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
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
