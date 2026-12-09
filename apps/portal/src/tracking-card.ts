import { API_PREFIX, orderTrackingSchema, type OrderTracking } from '@barff/shared';

/**
 * Chek sahifasidagi jonli kuzatuv (B15, docs/11 §7): buyurtma yo'lda bo'lsa — bosqich, masofa,
 * taxminiy vaqt, "Sizdan oldin N ta"; har 10 s yangilanadi. Xarita — Yandex havolasi orqali
 * (sahifa yengil qoladi, kalit kerak emas).
 */

const STAGES = [
  ['ON_THE_WAY', 'Yo‘lda'],
  ['APPROACHING', 'Yaqinlashmoqda'],
  ['ARRIVED', 'Yetib keldi'],
] as const;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function distanceText(m: number | null): string {
  if (m === null) return '—';
  if (m < 1000) return `${String(m)} m`;
  return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}

export function etaText(sec: number | null): string {
  if (sec === null) return '—';
  if (sec === 0) return 'Yetib keldi';
  return `~${String(Math.max(1, Math.round(sec / 60)))} daq`;
}

export function mapUrl(d: OrderTracking): string {
  const dest = `${String(d.destination.lat)},${String(d.destination.lng)}`;
  if (!d.courier) return `https://yandex.uz/maps/?pt=${dest.split(',').reverse().join(',')}&z=15`;
  const from = `${String(d.courier.lat)},${String(d.courier.lng)}`;
  return `https://yandex.uz/maps/?rtext=${from}~${dest}&rtt=auto`;
}

function render(box: HTMLElement, d: OrderTracking): void {
  const card = el('section', 'flex flex-col gap-3 rounded-lg border border-border bg-surface p-4');
  card.setAttribute('aria-label', 'Kuryer qayerda');
  card.append(el('h2', 'font-heading text-md font-bold', 'Kuryer qayerda'));
  const stageIdx = STAGES.findIndex(([s]) => s === d.stage);
  const steps = el('ol', 'grid grid-cols-3 gap-1 text-xs font-semibold');
  STAGES.forEach(([, label], i) => {
    const li = el(
      'li',
      `rounded-full px-2 py-1.5 text-center ${
        i < stageIdx
          ? 'bg-success-soft text-success'
          : i === stageIdx
            ? 'bg-primary text-on-primary'
            : 'bg-surface-2 text-3'
      }`,
      label,
    );
    if (i === stageIdx) li.setAttribute('aria-current', 'step');
    steps.append(li);
  });
  card.append(steps);
  const facts = el('div', 'grid grid-cols-2 gap-2 text-sm');
  for (const [k, v] of [
    ['Masofa', distanceText(d.distanceM)],
    ['Taxminan', etaText(d.etaSec)],
  ] as const) {
    const f = el('div', 'rounded-md bg-surface-2 p-2');
    f.append(el('p', 'text-xs text-2', k), el('p', 'font-semibold tabular-nums', v));
    facts.append(f);
  }
  card.append(facts);
  if (d.before > 0) {
    card.append(el('p', 'text-sm text-2', `Sizdan oldin ${String(d.before)} ta yetkazish`));
  }
  if (!d.courier) card.append(el('p', 'text-sm text-warning', 'Kuryer joylashuvi hali kelmadi'));
  else if (d.courier.stale) {
    card.append(el('p', 'text-sm text-warning', 'Signal biroz oldin kelgan — yangilanmoqda'));
  }
  card.append(el('p', 'text-sm', `Kuryer: ${d.courierName}`));
  const actions = el('div', 'grid grid-cols-2 gap-2');
  const map = el(
    'a',
    'flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-on-primary',
    'Xaritada ko‘rish',
  );
  map.href = mapUrl(d);
  map.target = '_blank';
  map.rel = 'noopener noreferrer';
  actions.append(map);
  if (d.courierPhone) {
    const call = el(
      'a',
      'flex min-h-11 items-center justify-center rounded-md border border-border px-4 text-sm font-semibold',
      'Qo‘ng‘iroq',
    );
    call.href = `tel:${d.courierPhone}`;
    actions.append(call);
  }
  card.append(actions);
  box.replaceChildren(card);
}

/** Yo'ldagi buyurtma uchun kuzatuvni boshlash. 404 — kuzatuv yopildi (karta olib tashlanadi). */
export function startTracking(box: HTMLElement, code: string): () => void {
  let timer = 0;
  let stopped = false;
  const tick = async () => {
    try {
      const res = await fetch(`${API_PREFIX}/public/receipts/${code}/tracking`, {
        headers: { accept: 'application/json' },
      });
      if (res.status === 404) {
        box.replaceChildren();
        return;
      }
      const parsed = res.ok ? orderTrackingSchema.safeParse(await res.json()) : null;
      if (parsed?.success) render(box, parsed.data);
    } catch {
      // internet yo'q — keyingi urinishda
    }
    if (!stopped) timer = window.setTimeout(() => void tick(), 10_000);
  };
  void tick();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
  };
}
