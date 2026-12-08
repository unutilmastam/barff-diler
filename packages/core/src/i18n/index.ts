import { LOCALES, type Locale } from '@barff/shared';
import i18next, { type i18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ru } from './ru';
import { uz, type Messages } from './uz';
import { uzCyrl } from './uz-Cyrl';

export const LOCALE_STORAGE_KEY = 'barff-locale';
export const DEFAULT_LOCALE: Locale = 'uz';

export const LOCALE_LABELS: Readonly<Record<Locale, string>> = {
  uz: "O'zbekcha",
  'uz-Cyrl': 'Ўзбекча',
  ru: 'Русский',
};

const resources: Record<Locale, { translation: Messages }> = {
  uz: { translation: uz },
  'uz-Cyrl': { translation: uzCyrl },
  ru: { translation: ru },
};

export function isLocale(v: unknown): v is Locale {
  return typeof v === 'string' && (LOCALES as readonly string[]).includes(v);
}

export function storedLocale(): Locale {
  try {
    const v = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isLocale(v)) return v;
  } catch {
    // Safari private rejimi
  }
  return DEFAULT_LOCALE;
}

/** `<html lang>` — ekran o'quvchilar va hyphenation uchun. */
function applyHtmlLang(locale: Locale) {
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
}

/** i18next ni ishga tushiradi (sinxron — resurslar bundle ichida). */
export function initI18n(locale: Locale = storedLocale()): i18n {
  const instance = i18next.createInstance();
  void instance.use(initReactI18next).init({
    resources,
    lng: locale,
    fallbackLng: DEFAULT_LOCALE,
    interpolation: { escapeValue: false },
    initAsync: false,
    returnNull: false,
  });
  applyHtmlLang(locale);
  instance.on('languageChanged', (lng) => {
    if (isLocale(lng)) applyHtmlLang(lng);
  });
  return instance;
}

export async function setLocale(instance: i18n, locale: Locale): Promise<void> {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // e'tiborsiz
  }
  await instance.changeLanguage(locale);
}

export type { Messages };
export { ru, uz, uzCyrl };
