import { toast } from '@barff/ui';
import type { TFunction } from 'i18next';
import { pageMessagesReady } from '../i18n';

/**
 * Yangi versiya (docs/08 §5): avtomatik qayta yuklash YO'Q — kuryer forma to'ldirayotgan
 * bo'lishi mumkin. Toast "Yangilash" tugmasi bilan, foydalanuvchi o'zi bosadi.
 */
export function showUpdateReady(t: TFunction, apply: () => void): void {
  // `pwa.*` matnlari sahifa bo'limlarida (lazy) — yuklanishini kutamiz.
  void pageMessagesReady().then(() => {
    toast.info(t('pwa.updateReady'), {
      id: 'pwa-update',
      duration: Number.POSITIVE_INFINITY,
      action: { label: t('pwa.update'), onClick: apply },
    });
  });
}

/** Har soatda yangi versiya bormi — uzoq ochiq turadigan ilovalar (ombor, admin) uchun. */
export function checkForUpdatesHourly(reg: ServiceWorkerRegistration | undefined): void {
  if (!reg) return;
  setInterval(
    () => {
      if (navigator.onLine) void reg.update().catch(() => undefined);
    },
    60 * 60 * 1000,
  );
}
