/**
 * Yangi topshiriq signali: fayl yo'q — WebAudio bilan uch ton (kuryer ko'chada, balandroq).
 * Brauzer ovozni faqat foydalanuvchi bosgandan keyin ruxsat beradi — `unlockSound`.
 */
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  return ctx;
}

export function unlockSound(): void {
  void audio()?.resume();
}

export function playNewTask(): void {
  const ac = audio();
  if (ac?.state !== 'running') return;
  const t0 = ac.currentTime;
  for (const [i, freq] of [660, 880, 1320].entries()) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const start = t0 + i * 0.18;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
    osc.connect(gain).connect(ac.destination);
    osc.start(start);
    osc.stop(start + 0.17);
  }
}
