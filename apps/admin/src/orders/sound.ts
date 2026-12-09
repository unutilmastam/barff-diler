/**
 * Yangi buyurtma signali (docs/06): fayl yo'q — WebAudio bilan qisqa ikki ton.
 * Brauzer ovozni faqat foydalanuvchi bosgandan keyin ruxsat beradi — `unlockSound` tugma bosilganda.
 */
const KEY = 'barff-admin-order-sound';
let ctx: AudioContext | null = null;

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

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  return ctx;
}

export function unlockSound(): void {
  void audio()?.resume();
}

export function playNewOrder(): void {
  const ac = audio();
  if (ac?.state !== 'running') return;
  const t0 = ac.currentTime;
  for (const [i, freq] of [880, 1320].entries()) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const start = t0 + i * 0.16;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
    osc.connect(gain).connect(ac.destination);
    osc.start(start);
    osc.stop(start + 0.15);
  }
}
