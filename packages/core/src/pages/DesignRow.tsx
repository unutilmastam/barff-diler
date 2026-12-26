import { DesignToggle, ListRow, useCanChooseDesign } from '@barff/ui';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** B113: Sozlamalar → Dizayn (Klassik / Yumshoq) — SMY ikkalasini yoqqan bo'lsa. Alohida bo'lak. */
export default function DesignRow() {
  const { t } = useTranslation();
  const can = useCanChooseDesign();
  if (!can) return null;
  return (
    <ListRow
      icon={<Sparkles />}
      iconTone="violet"
      title={t('settings.design')}
      trailing={
        <DesignToggle
          labels={{
            group: t('settings.design'),
            classic: t('settings.designClassic'),
            soft: t('settings.designSoft'),
          }}
        />
      }
    />
  );
}
