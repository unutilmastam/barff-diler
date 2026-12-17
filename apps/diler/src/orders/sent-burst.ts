/**
 * B86: buyurtma omborga yuborilgach ekran o'rtasida fonsiz 3D "yuborildi" ikonkasi.
 * React'siz (oddiy DOM + CSS, `theme.css` dagi `.barff-burst*`) — sahifa almashganda ham
 * ko'rinib turadi. Lazy yuklanadi: asosiy bundle hajmiga qo'shilmaydi.
 */
const DOTS = [
  '--tile-amber-1',
  '--tile-pink-1',
  '--tile-green-1',
  '--tile-sky-1',
  '--tile-violet-1',
];

// Ikonka geometriyasi: lucide "send" (SVG, CLAUDE.md qoidasi 8).
const ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/>' +
  '<path d="m21.854 2.147-10.94 10.939"/></svg>';

export function sentBurst(): void {
  if (typeof document === 'undefined') return;
  const root = document.createElement('div');
  root.className = 'barff-burst';
  root.setAttribute('aria-hidden', 'true');
  root.dataset.testid = 'sent-burst';
  const box = document.createElement('div');
  box.className = 'barff-burst-box';
  const ring = document.createElement('span');
  ring.className = 'barff-burst-ring';
  box.append(ring);
  for (let i = 0; i < 14; i++) {
    const dot = document.createElement('span');
    dot.className = 'barff-burst-dot';
    dot.style.setProperty('--a', `${String(Math.round((360 / 14) * i))}deg`);
    dot.style.background = `var(${DOTS[i % DOTS.length] ?? '--tile-sky-1'})`;
    box.append(dot);
  }
  const tile = document.createElement('div');
  tile.className = 'barff-burst-tile';
  tile.innerHTML = ICON;
  box.append(tile);
  root.append(box);
  document.body.append(root);
  window.setTimeout(() => {
    root.remove();
  }, 2000);
}
