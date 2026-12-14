/**
 * Ilova ochilganda bir marta (docs/08 §4–5):
 * - `--kb-height`: iPhone klaviaturasi balandligi (visualViewport) — Sheet/pastki tugmalar
 *   klaviatura ustida qoladi;
 * - `navigator.storage.persist()` — iOS uzoq ishlatilmagan ilova ma'lumotini o'chirmasin;
 * - Android o'rnatish taklifini ushlab qolish.
 * Ma'lumotni yangilash (`visibilitychange`) — TanStack Query `refetchOnWindowFocus` qiladi.
 */
import { armAudioUnlock } from '../notifications/sound';
import { captureInstallPrompt, isStandalone } from './env';

/** Xarita konteyneri — ikki barmoq bilan kattalashtirish faqat shu yerda (docs/16 R8). */
const MAP_SELECTOR = '.barff-map';

/**
 * iOS Safari `user-scalable=no` va `touch-action` ni sahifa zoom'i uchun to'liq hisobga olmaydi:
 * `gesture*` hodisalari xaritadan tashqarida bekor qilinadi. Xarita ichida — o'tkaziladi
 * (Yandex xaritasi o'z zoom'ini qiladi). Faqat gesture hodisalari — scroll sekinlashmaydi.
 */
export function blockPagePinchZoom(target: Document = document): () => void {
  const block = (e: Event) => {
    const el = e.target;
    if (el instanceof Element && el.closest(MAP_SELECTOR)) return;
    e.preventDefault();
  };
  const events = ['gesturestart', 'gesturechange', 'gestureend'] as const;
  for (const name of events) target.addEventListener(name, block, { passive: false });
  return () => {
    for (const name of events) target.removeEventListener(name, block);
  };
}

export function startPwaRuntime(): void {
  if (typeof window === 'undefined') return;
  captureInstallPrompt();
  blockPagePinchZoom();
  // B28 (R10): ovozli signal — birinchi bosishda ochiladi (iOS talabi).
  armAudioUnlock();

  const vv = window.visualViewport;
  if (vv) {
    const root = document.documentElement;
    let last = -1;
    const update = () => {
      const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      // Kichik farqlar (manzil paneli) — klaviatura emas.
      const value = kb > 80 ? kb : 0;
      if (value === last) return;
      last = value;
      root.style.setProperty('--kb-height', `${value}px`);
      root.toggleAttribute('data-keyboard', value > 0);
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
  }

  if (isStandalone()) {
    if ('storage' in navigator && 'persist' in navigator.storage) {
      void navigator.storage.persist().catch(() => false);
    }
  }
}
