/**
 * B35: ilova yaratuvchisi bilan aloqa (Sozlamalar → "Ilova haqida").
 * Telegram foydalanuvchi nomi `@` siz; `null` — havola ko'rsatilmaydi (SAVOLLAR 172).
 */
export const CREATOR_TELEGRAM: string | null = null;

export function telegramUrl(username: string): string {
  return `https://t.me/${encodeURIComponent(username.replace(/^@/, ''))}`;
}
