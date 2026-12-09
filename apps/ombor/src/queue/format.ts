import { useTranslation } from 'react-i18next';
import { tashkentDay } from './api';

/** `YYYY-MM-DD` → "Bugun" / "Ertaga" / "12.12". */
export function useDayLabel() {
  const { t } = useTranslation();
  return (date: string, now = new Date()): string => {
    if (date === tashkentDay(0, now)) return t('ombor.day.today');
    if (date === tashkentDay(1, now)) return t('ombor.day.tomorrow');
    if (date === tashkentDay(-1, now)) return t('ombor.day.yesterday');
    const [, m, d] = date.split('-');
    return `${d ?? ''}.${m ?? ''}`;
  };
}

export const slotText = (slot: string) => slot.replace('-', '–');
