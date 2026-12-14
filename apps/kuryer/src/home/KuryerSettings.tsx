import { Input, ListGroup, Switch } from '@barff/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dailyGoal, setDailyGoal, setSoundEnabled, soundEnabled } from '../tasks/api';
import { unlockSound } from '../tasks/sound';

/** Sozlamalar → kuryer bo'limi (B31): yangi topshiriq ovozi, kunlik maqsad. */
export function KuryerSettings() {
  const { t } = useTranslation();
  const [sound, setSound] = useState(soundEnabled);
  const [goal, setGoal] = useState(() => {
    const g = dailyGoal();
    return g === null ? '' : String(g);
  });
  return (
    <ListGroup title={t('courier.settings.title')} footer={t('courier.settings.location')}>
      <label className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 py-2">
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
      <div className="px-4 py-3">
        <Input
          label={t('courier.app.goalSetting')}
          hint={t('courier.app.goalSettingHint')}
          type="number"
          inputMode="numeric"
          min={1}
          max={500}
          value={goal}
          onChange={(e) => {
            const v = e.target.value;
            setGoal(v);
            const n = Number(v);
            setDailyGoal(
              v.trim() === '' || !Number.isInteger(n) || n <= 0 ? null : Math.min(n, 500),
            );
          }}
        />
      </div>
    </ListGroup>
  );
}
