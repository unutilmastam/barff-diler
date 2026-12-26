import { DesignToggle, IconTile3D, ListRow, useAllowedDesigns } from '@barff/ui';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** B114: "Klassik silliq" matni shu (lazy) bo'lakda — boshlang'ich JS chegarada (≤ 180 kB). */
const SOFT_CLASSIC: Record<string, string> = {
  ru: 'Мягкий классический',
  'uz-Cyrl': 'Классик силлиқ',
};

/**
 * B113: Sozlamalar → Dizayn — SMY bir nechta dizaynni yoqqan bo'lsa. Alohida bo'lak.
 * B114: uchta dizayn (Agent) — tanlov sarlavha ostida, to'liq kenglikda.
 */
export default function DesignRow() {
  const { t, i18n } = useTranslation();
  const allowed = useAllowedDesigns();
  if (allowed.length < 2) return null;
  const toggle = (
    <DesignToggle
      className={
        allowed.length > 2
          ? 'w-full [&>button]:flex-1 [&>button]:whitespace-nowrap [&>button]:px-2 [&>button>svg]:hidden'
          : undefined
      }
      labels={{
        group: t('settings.design'),
        classic: t('settings.designClassic'),
        soft: t('settings.designSoft'),
        softClassic: SOFT_CLASSIC[i18n.language] ?? 'Klassik silliq',
      }}
    />
  );
  if (allowed.length === 2) {
    return (
      <ListRow
        icon={<Sparkles />}
        iconTone="violet"
        title={t('settings.design')}
        trailing={toggle}
      />
    );
  }
  return (
    <div className="flex flex-col gap-2.5 px-4 py-3">
      <div className="flex items-center gap-3">
        <IconTile3D tone="violet">
          <Sparkles />
        </IconTile3D>
        <span className="text-[15px] font-medium text-1">{t('settings.design')}</span>
      </div>
      {toggle}
    </div>
  );
}
