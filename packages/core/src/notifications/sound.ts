/**
 * Ilova ichidagi ovozli signal (B28, docs/16 R10, docs/08 §ovoz): fayl yo'q — WebAudio tonlari.
 * Brauzer (ayniqsa iOS) ovozni faqat foydalanuvchi bir marta bosgandan keyin ruxsat beradi:
 * birinchi bosishda `AudioContext` ochiladi (`armAudioUnlock`). Ilova yopiq bo'lsa ovozni
 * tizim push bildirishnomasi bilan chaladi. Mijoz ovoz fayli bersa — shu modul almashtiriladi
 * (SAVOLLAR 138).
 */
let ctx: AudioContext | null = null;
let lastAt = Number.NEGATIVE_INFINITY;

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  return ctx;
}

export function unlockAudio(): void {
  void audio()?.resume();
}

/** Birinchi bosishda ovozni ochadi (bir marta). */
export function armAudioUnlock(target: Document = document): void {
  target.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
}

export interface ChimeOptions {
  freqs: readonly number[];
  type?: OscillatorType;
  /** Tonlar orasidagi vaqt (s). */
  gap?: number;
  peak?: number;
  /** Bir ton davomiyligi (s). */
  length?: number;
}

/** Oxirgi signal vaqti (ms, `performance.now`) — ketma-ket signallarni birlashtirish uchun. */
export function lastChimeAt(): number {
  return lastAt;
}

/** Tonlar ketma-ketligi. Ovoz hali ochilmagan bo'lsa — jim (xato emas). */
export function playChime({
  freqs,
  type = 'sine',
  gap = 0.16,
  peak = 0.25,
  length = 0.14,
}: ChimeOptions): boolean {
  const ac = audio();
  if (ac?.state !== 'running') return false;
  lastAt = performance.now();
  const t0 = ac.currentTime;
  for (const [i, freq] of freqs.entries()) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const start = t0 + i * gap;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain).connect(ac.destination);
    osc.start(start);
    osc.stop(start + length + 0.01);
  }
  return true;
}

/**
 * Yangi bildirishnoma signali. Shu hodisa uchun ilova o'z signalini (kuryer — yangi topshiriq,
 * admin — yangi buyurtma) yaqinda chalgan bo'lsa — takrorlanmaydi.
 */
export function playNotify(quietWindowMs = 60_000): boolean {
  if (performance.now() - lastAt < quietWindowMs) return false;
  return playChime({ freqs: [988, 1319], type: 'sine', gap: 0.14, peak: 0.22, length: 0.12 });
}
