/** B41: bosh sahifa formatlari (ixcham summa, o'sish foizi, buyurtma vaqti, hafta kuni). */

/** 12 500 000 → "12.5M", 782 000 → "782K". */
export function compactMoney(n: number, language: string): string {
  const abs = Math.abs(n);
  const unit =
    abs >= 1e9
      ? ([1e9, 'B'] as const)
      : abs >= 1e6
        ? ([1e6, 'M'] as const)
        : abs >= 1e3
          ? ([1e3, 'K'] as const)
          : null;
  if (!unit) return String(Math.round(n));
  const v = n / unit[0];
  const text = (Math.round(v * 10) / 10).toString();
  return `${language === 'ru' ? text.replace('.', ',') : text}${unit[1]}`;
}

/** Kechaga nisbatan o'sish foizi; kecha 0 bo'lsa — null (ko'rsatilmaydi). */
export function deltaPercent(today: number, yesterday: number): number | null {
  if (yesterday <= 0) return null;
  return Math.round(((today - yesterday) / yesterday) * 100);
}

const TZ = 'Asia/Tashkent';

/** "14.12, 16:45" (Toshkent vaqti). */
export function orderTime(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const p = (type: Intl.DateTimeFormatPartTypes) => parts.find((x) => x.type === type)?.value ?? '';
  return `${p('day')}.${p('month')}, ${p('hour')}:${p('minute')}`;
}

const SHORT: Record<string, readonly string[]> = {
  uz: ['Yak', 'Dush', 'Sesh', 'Chor', 'Pay', 'Jum', 'Shan'],
  'uz-Cyrl': ['Якш', 'Душ', 'Сеш', 'Чор', 'Пай', 'Жум', 'Шан'],
  ru: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
};

/** "2026-12-14" → "Yak 14". */
export function shortWeekday(isoDay: string, language: string): string {
  const [y, m, d] = isoDay.split('-').map(Number);
  if (!y || !m || !d) return isoDay;
  const wd = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  const names = SHORT[language] ?? SHORT.uz ?? [];
  return `${names[wd] ?? ''} ${String(d)}`;
}
