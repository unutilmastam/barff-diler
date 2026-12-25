import { DesignToggle, Icon, IconTile3D, Input, ListGroup, Switch } from '@barff/ui';
import { Sparkles } from 'lucide-react';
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
      <div className="flex min-h-14 items-center gap-3 px-4 py-2">
        <IconTile3D tone="violet">
          <Sparkles />
        </IconTile3D>
        <span className="min-w-0 flex-1 text-[15px] font-medium text-1">
          {t('settings.design')}
        </span>
        <DesignToggle
          labels={{
            group: t('settings.design'),
            classic: t('settings.designClassic'),
            soft: t('settings.designSoft'),
          }}
        />
      </div>
      <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2">
        <IconTile3D tone="warning">
          <Icon.SetSound />
        </IconTile3D>
        <span className="min-w-0 flex-1 text-[15px] font-medium text-1">
          {t('courier.settings.sound')}
        </span>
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
      <div className="flex items-start gap-3 px-4 py-3">
        <IconTile3D tone="success" className="mt-7">
          <Icon.SetTarget />
        </IconTile3D>
        <Input
          containerClassName="min-w-0 flex-1"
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
