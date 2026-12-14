import { playSound, unlockAudio } from '@barff/core';

/**
 * Yangi topshiriq signali: BARFF ovoz fayli (B32, core `playSound`), zaxira — WebAudio tonlari.
 * Brauzer ovozni faqat foydalanuvchi bosgandan keyin ruxsat beradi — `unlockSound`.
 * Umumiy ovoz moduli (core) — bildirishnoma signali bilan ikki marta chalinmaydi (B28).
 */
export function unlockSound(): void {
  unlockAudio();
}

export function playNewTask(): void {
  playSound({
    volume: 1,
    fallback: { freqs: [660, 880, 1320], type: 'triangle', gap: 0.18, peak: 0.35, length: 0.16 },
  });
}
