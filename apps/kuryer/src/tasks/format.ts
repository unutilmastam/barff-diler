import { useTranslation } from 'react-i18next';

/** Toshkent bo'yicha kun (`YYYY-MM-DD`). */
export function tashkentDay(offsetDays = 0, now = new Date()): string {
  const d = new Date(now.getTime() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(d);
}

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

/** Toshkent vaqti: "14:05". */
export function timeText(iso: string): string {
  return new Intl.DateTimeFormat('uz-UZ', {
    timeZone: 'Asia/Tashkent',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

/** Kun va vaqt: "09.12 14:05". */
export function dateTimeText(iso: string): string {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tashkent',
    day: '2-digit',
    month: '2-digit',
  }).format(d);
  return `${day.replace('/', '.')} ${timeText(iso)}`;
}

/** Masofa km (1 kasr). */
export function kmText(meters: number): string {
  return (Math.round(meters / 100) / 10).toFixed(1);
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}
