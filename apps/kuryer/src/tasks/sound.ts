import { playChime, unlockAudio } from '@barff/core';

/**
 * Yangi topshiriq signali: fayl yo'q — WebAudio bilan uch ton (kuryer ko'chada, balandroq).
 * Brauzer ovozni faqat foydalanuvchi bosgandan keyin ruxsat beradi — `unlockSound`.
 * Umumiy ovoz moduli (core) — bildirishnoma signali bilan ikki marta chalinmaydi (B28).
 */
export function unlockSound(): void {
  unlockAudio();
}

export function playNewTask(): void {
  playChime({ freqs: [660, 880, 1320], type: 'triangle', gap: 0.18, peak: 0.35, length: 0.16 });
}
