import { API_PREFIX, publicReceiptSchema, receiptCodeSchema } from '@barff/shared';
import {
  qrMatrix,
  qrPath,
  receiptFooter,
  receiptLines,
  type ReceiptLine,
} from '@barff/ui/receipt/core';
import { startTracking } from './tracking-card';

// Ommaviy chek sahifasi (docs/14 §4): /c/<code>. Faqat chek va holat — boshqa hech narsa.
const stored = localStorage.getItem('barff-theme');
const dark =
  stored === 'dark' ||
  (stored !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
document.documentElement.dataset.theme = dark ? 'dark' : 'light';

const root = document.getElementById('receipt');
const status = document.getElementById('status');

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

function lineEl(l: ReceiptLine): HTMLElement {
  const cls = ['whitespace-pre'];
  if (l.kind === 'center' || l.kind === 'title') cls.push('text-center');
  if (l.kind === 'title') cls.push('font-heading text-lg font-extrabold');
  if (l.kind === 'total') cls.push('font-bold');
  if (l.kind === 'small') cls.push('opacity-70');
  return el('div', cls.join(' '), l.text || ' ');
}

function showError(title: string, text: string): void {
  if (!root) return;
  root.removeAttribute('aria-busy');
  root.replaceChildren(el('div', 'rounded-lg border border-border bg-surface p-6 text-center', ''));
  const box = root.firstElementChild;
  box?.append(
    el('p', 'font-heading text-lg font-bold', title),
    el('p', 'mt-1 text-sm text-2', text),
  );
  const retry = el(
    'button',
    'mt-4 min-h-11 rounded-md bg-primary px-5 font-semibold text-on-primary',
    'Qayta urinish',
  );
  retry.type = 'button';
  retry.addEventListener('click', () => {
    void load();
  });
  box?.append(retry);
}

async function load(): Promise<void> {
  const code = location.pathname.split('/').filter(Boolean).at(-1) ?? '';
  if (!receiptCodeSchema.safeParse(code).success) {
    showError('Chek topilmadi', 'Havola noto‘g‘ri. Dilerdan yangi chek so‘rang.');
    return;
  }
  let res: Response;
  try {
    res = await fetch(`${API_PREFIX}/public/receipts/${code}`, {
      headers: { accept: 'application/json' },
    });
  } catch {
    showError('Internet yo‘q', 'Internetni tekshirib, qayta urinib ko‘ring.');
    return;
  }
  if (res.status === 404) {
    showError('Chek topilmadi', 'Havola noto‘g‘ri yoki chek o‘chirilgan.');
    return;
  }
  const parsed = res.ok ? publicReceiptSchema.safeParse(await res.json()) : null;
  if (!parsed?.success) {
    showError('Chekni ochib bo‘lmadi', 'Birozdan keyin qayta urinib ko‘ring.');
    return;
  }
  const { snapshot, status: orderStatus } = parsed.data;
  document.title = `BARFF — ${snapshot.orderNumber}`;
  if (status) {
    status.replaceChildren();
    if (orderStatus === 'ON_THE_WAY') {
      status.append(
        el(
          'p',
          'rounded-md bg-primary-soft px-4 py-3 text-center font-semibold text-primary',
          'Kuryer yo‘lda — buyurtma tez orada yetib keladi',
        ),
      );
      const live = el('div', 'mt-3 w-full');
      status.append(live);
      startTracking(live, code);
    } else if (orderStatus === 'DELIVERED') {
      status.append(el('p', 'text-center text-sm text-2', 'Buyurtma yetkazilgan'));
    } else if (orderStatus === 'CANCELLED' || orderStatus === 'REJECTED') {
      status.append(el('p', 'text-center text-sm text-danger', 'Buyurtma bekor qilingan'));
    }
  }
  const paper = el(
    'div',
    'receipt-paper mx-auto w-fit max-w-full overflow-x-auto bg-white px-4 pt-4 pb-6 font-mono text-[12px] leading-[1.45] text-black shadow-md',
  );
  for (const l of receiptLines(snapshot, 58)) paper.append(lineEl(l));
  const m = qrMatrix(location.href);
  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', `0 0 ${String(m.length)} ${String(m.length)}`);
  svg.setAttribute('class', 'mx-auto my-2 size-28');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'QR — shu chek havolasi');
  const path = document.createElementNS(svgNs, 'path');
  path.setAttribute('d', qrPath(m));
  svg.append(path);
  paper.append(svg);
  for (const l of receiptFooter(snapshot, 58)) paper.append(lineEl(l));
  root?.removeAttribute('aria-busy');
  root?.replaceChildren(paper);
}

void load();
