/**
 * iPhone status bar foni (soat, batareya): `black-translucent` rejimida ular oq rangda —
 * oq shisha sarlavha ustida ko'rinmay qolardi. Safe-area balandligida to'q yashil chiziq
 * (brauzerda va Android'da balandligi 0 — ko'rinmaydi).
 */
export function StatusBarScrim() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-(--safe-top) bg-sidebar"
    />
  );
}
