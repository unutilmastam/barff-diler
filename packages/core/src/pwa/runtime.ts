/**
 * Ilova ochilganda bir marta (docs/08 §4–5):
 * - `--kb-height`: iPhone klaviaturasi balandligi (visualViewport) — Sheet/pastki tugmalar
 *   klaviatura ustida qoladi;
 * - `navigator.storage.persist()` — iOS uzoq ishlatilmagan ilova ma'lumotini o'chirmasin;
 * - Android o'rnatish taklifini ushlab qolish.
 * Ma'lumotni yangilash (`visibilitychange`) — TanStack Query `refetchOnWindowFocus` qiladi.
 */
import { captureInstallPrompt, isStandalone } from './env';

export function startPwaRuntime(): void {
  if (typeof window === 'undefined') return;
  captureInstallPrompt();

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
