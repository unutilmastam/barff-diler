import { playSound, unlockAudio } from '@barff/core';

/**
 * Yangi buyurtma signali (docs/06): BARFF ovoz fayli (B32, core `playSound`), zaxira — WebAudio tonlari.
 * Brauzer ovozni faqat foydalanuvchi bosgandan keyin ruxsat beradi — `unlockSound` tugma bosilganda.
 * Umumiy ovoz moduli (core) — bildirishnoma signali bilan ikki marta chalinmaydi (B28).
 */
const KEY = 'barff-admin-order-sound';

export function soundEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // saqlanmaydi — joriy sessiyada ishlaydi
  }
}

export function unlockSound(): void {
  unlockAudio();
}

export function playNewOrder(): void {
  playSound({
    volume: 0.9,
    fallback: { freqs: [880, 1320], type: 'sine', gap: 0.16, peak: 0.25, length: 0.14 },
  });
}
