/** Toshkent vaqti (docs: bazada UTC, ekranda Asia/Tashkent). */
const TIME = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Tashkent',
});
const DATE_TIME = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Tashkent',
});

/** "14:05" */
export function formatTime(iso: string): string {
  return TIME.format(new Date(iso));
}

/** "09.12, 14:05" */
export function formatDateTime(iso: string): string {
  return DATE_TIME.format(new Date(iso));
}

/** "2026-12-10" → "10.12" */
export function formatShortDay(ymd: string): string {
  const [, m, d] = ymd.split('-');
  return `${d ?? ''}.${m ?? ''}`;
}
