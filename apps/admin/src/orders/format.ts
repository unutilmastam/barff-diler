/** Vaqt va sana (Toshkent). Intl `uz` ICU har brauzerda yo'q — raqamli format. */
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

export const formatTime = (iso: string) => TIME.format(new Date(iso));
export const formatDateTime = (iso: string) => DATE_TIME.format(new Date(iso));

/** "2026-12-10" → "10.12". */
export function formatDay(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d ?? ''}.${m ?? ''}`;
}

/** "420 m" / "1,2 km". */
export function formatMeters(m: number): string {
  return m < 1000 ? `${String(m)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}
