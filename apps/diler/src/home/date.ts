/**
 * Bosh ekran sanasi ("Seshanba, 9-dekabr"). Android Chrome'da o'zbek tili ICU ma'lumoti yo'q
 * (Intl "M12 9, Wed" beradi) — uz va uz-Cyrl nomlari shu yerda, rus — Intl.
 */
const UZ = {
  weekdays: ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'],
  months: [
    'yanvar',
    'fevral',
    'mart',
    'aprel',
    'may',
    'iyun',
    'iyul',
    'avgust',
    'sentabr',
    'oktabr',
    'noyabr',
    'dekabr',
  ],
};
const UZ_CYRL = {
  weekdays: ['Якшанба', 'Душанба', 'Сешанба', 'Чоршанба', 'Пайшанба', 'Жума', 'Шанба'],
  months: [
    'январ',
    'феврал',
    'март',
    'апрел',
    'май',
    'июн',
    'июл',
    'август',
    'сентабр',
    'октабр',
    'ноябр',
    'декабр',
  ],
};

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/** Toshkent bo'yicha bugun: "Chorshanba, 9-dekabr". */
export function homeDate(now: Date, language: string): string {
  return longDate(now, language, 'Asia/Tashkent');
}

/** "2026-12-10" (kalendar kuni) → "Payshanba, 10-dekabr". */
export function dayLabel(iso: string, language: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return longDate(new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, d ?? 1, 12)), language, 'UTC');
}

function longDate(now: Date, language: string, timeZone: string): string {
  if (language === 'ru') {
    const s = new Intl.DateTimeFormat('ru-RU', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone,
    }).format(now);
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  const parts = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
    timeZone,
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const names = language === 'uz-Cyrl' ? UZ_CYRL : UZ;
  const weekday = names.weekdays[WEEKDAY_INDEX[get('weekday')] ?? 0] ?? '';
  const month = names.months[Number(get('month')) - 1] ?? '';
  return `${weekday}, ${String(Number(get('day')))}-${month}`;
}
