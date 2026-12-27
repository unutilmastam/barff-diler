/**
 * Yangi yil bezagi (SMY Control → "Yangi yil bezagi" tugmasi).
 *
 * Ilova DOM'iga tegmaydi: barcha bezak alohida `position: fixed` qatlamda chiziladi va har kadrda
 * nishon elementlar (logo, sarlavhadagi dumaloq tugmalar, sarlavha) o'lchamiga qarab joylashadi.
 * Shuning uchun bosishlarga xalaqit bermaydi (`pointer-events: none`), dialoglar (z-50) ostida qoladi
 * va o'chirilganda izsiz olib tashlanadi.
 *
 * - qor yog'ishi (canvas, past zichlik; `prefers-reduced-motion` da — yo'q);
 * - logo ustida qor qalpog'i va yonida miltillovchi yulduzchalar;
 * - sarlavhadagi dumaloq tugmalar ustida qor;
 * - sarlavha pastida rangli chiroqli gulchambar;
 * - kuniga bir marta "Yangi yil muborak!" yorlig'i.
 *
 * Ranglar faqat CSS o'zgaruvchilaridan (`--ny-*`, design/tokens.css). Fayl sof DOM —
 * Unutilmas Ta'm sahifalari uchun ham shu manbadan IIFE yig'iladi (scripts/build-newyear.sh).
 */

export interface NewYearOptions {
  /** Qor qalpog'i qo'yiladigan logolar. */
  logos: string;
  /** Sarlavhalar (gulchambar shu elementning pastki qirrasiga osiladi). */
  headers: string;
  /** Dumaloq tugmalar qidiriladigan joy (sarlavha ichidagi `button`, `a`). */
  chipScope: string;
  /** Qo'shimcha aniq tugmalar (ixtiyoriy). */
  chips?: string;
  /** Tabriknoma matni; null — ko'rsatilmaydi. */
  greeting?: string | null;
  /** localStorage kaliti (kuniga bir marta). */
  storageKey?: string;
}

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  amp: number;
  ph: number;
  w: number;
  a: number;
}

interface Tracked {
  el: Element;
  node: HTMLDivElement;
  kind: 'logo' | 'chip' | 'pill';
}

const ROOT_ID = 'ny-root';
const MAX_CHIPS = 6;

const CSS = `
#${ROOT_ID}{position:fixed;inset:0;pointer-events:none;z-index:45;overflow:hidden;contain:strict}
#${ROOT_ID} canvas{position:absolute;inset:0;width:100%;height:100%}
#${ROOT_ID} .ny-cap{position:absolute;left:0;top:0;will-change:transform;filter:drop-shadow(0 1px 2px var(--ny-snow-glow)) drop-shadow(0 0 .6px var(--ny-snow-shade))}
#${ROOT_ID} .ny-cap svg{display:block;width:100%;height:100%;overflow:visible}
#${ROOT_ID} .ny-star{position:absolute;width:12px;height:12px;margin:-6px 0 0 -6px;color:var(--ny-star);animation:ny-tw 2.4s ease-in-out infinite}
#${ROOT_ID} .ny-gar{position:absolute;left:0;top:0;height:26px;will-change:transform}
#${ROOT_ID} .ny-gar svg{display:block;width:100%;height:100%;overflow:visible}
#${ROOT_ID} .ny-b{animation:ny-bulb 1.8s ease-in-out infinite}
#${ROOT_ID} .ny-hi{position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 96px);transform:translate(-50%,24px);opacity:0;display:flex;align-items:center;gap:10px;padding:10px 18px 10px 12px;border-radius:999px;background:var(--ny-card);color:var(--ny-card-fg);font:600 15px/1.2 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;box-shadow:0 10px 30px var(--ny-shadow);white-space:nowrap;transition:opacity .45s ease,transform .45s cubic-bezier(.2,.9,.3,1.3)}
#${ROOT_ID} .ny-hi.on{opacity:1;transform:translate(-50%,0)}
#${ROOT_ID} .ny-hi svg{width:28px;height:28px;flex:none}
@keyframes ny-tw{0%,100%{opacity:.15;transform:scale(.5) rotate(0)}50%{opacity:1;transform:scale(1) rotate(45deg)}}
@keyframes ny-bulb{0%,100%{opacity:1}50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){#${ROOT_ID} .ny-star,#${ROOT_ID} .ny-b{animation:none}#${ROOT_ID} .ny-hi{transition:none}}
`;

/** Keng logo uchun qor qalpog'i (viewBox 200×44): do'mboq tepa, pastida tomchilar. */
const LOGO_CAP = `<svg viewBox="0 0 200 44" preserveAspectRatio="none" aria-hidden="true">
<path fill="var(--ny-snow)" d="M2 30C3 19 13 14 24 18 31 8 49 5 60 13 70 4 90 5 99 14 110 4 131 6 140 14 150 6 170 8 178 17 189 13 199 19 198 30L198 31C192 35 187 32 181 34 177 35 177 42 173 42 169 42 171 35 165 34L124 34C118 34 118 40 114 40 110 40 111 34 105 34L66 34C60 34 61 43 56 43 51 43 52 34 46 34L20 34C13 34 8 34 2 31Z"/>
<path fill="var(--ny-snow-shade)" opacity=".55" d="M2 31C8 34 13 34 20 34L46 34C52 34 51 43 56 43 61 43 60 34 66 34L105 34C111 34 110 40 114 40 118 40 118 34 124 34L165 34C171 35 169 42 173 42 177 42 177 35 181 34 187 32 192 35 198 31L198 33C192 37 187 34 182 36 179 37 178 44 173 44 168 44 169 37 165 36L124 36C119 36 119 42 114 42 109 42 110 36 105 36L66 36C61 36 61 45 56 45 51 45 51 36 46 36L20 36C12 36 7 36 2 33Z"/>
<path fill="var(--ny-snow-hi)" d="M30 17C38 11 50 10 58 15 50 13 40 14 30 17ZM104 13C112 8 124 9 132 14 124 12 114 12 104 13Z"/>
</svg>`;

/** Dumaloq tugma uchun qor qalpog'i (viewBox 100×60): doira tepasini o'raydi. */
const CHIP_CAP = `<svg viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true">
<path fill="var(--ny-snow)" d="M6 44C4 30 12 17 24 12 30 4 44 0 54 4 64 0 78 4 82 12 92 16 98 30 95 44 91 49 86 45 82 47 79 49 79 56 75 56 71 56 72 48 67 46 58 42 42 42 33 46 29 48 30 53 26 53 22 53 23 47 18 46 13 45 9 49 6 44Z"/>
<path fill="var(--ny-snow-shade)" opacity=".6" d="M6 44C9 49 13 45 18 46 23 47 22 53 26 53 30 53 29 48 33 46 42 42 58 42 67 46 72 48 71 56 75 56 79 56 79 49 82 47 86 45 91 49 95 44L95 47C91 52 86 48 83 50 80 52 80 59 75 59 70 59 71 51 67 49 58 45 42 45 33 49 30 51 31 56 26 56 21 56 22 50 18 49 13 48 9 52 6 47Z"/>
<path fill="var(--ny-snow-hi)" d="M26 15C32 8 42 6 50 8 42 9 34 11 26 15Z"/>
</svg>`;

const STAR = `<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M12 0C13 8 16 11 24 12 16 13 13 16 12 24 11 16 8 13 0 12 8 11 11 8 12 0Z"/></svg>`;

const TREE = `<svg viewBox="0 0 32 32" aria-hidden="true">
<path fill="var(--ny-star)" d="M16 1l1.6 3.3 3.6.5-2.6 2.5.6 3.6L16 9.2l-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z"/>
<path fill="var(--ny-tree)" d="M16 8l6 8h-3l5 6h-3.5l5.5 6H5l5.5-6H7l5-6H9z"/>
<rect x="14" y="28" width="4" height="3" rx="1" fill="var(--ny-wire)"/>
<circle cx="13" cy="17" r="1.4" fill="var(--ny-bulb-1)"/><circle cx="19" cy="21" r="1.4" fill="var(--ny-bulb-2)"/>
<circle cx="12" cy="25" r="1.4" fill="var(--ny-bulb-4)"/><circle cx="21" cy="26" r="1.4" fill="var(--ny-bulb-1)"/>
</svg>`;

function css(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Gulchambar: osilgan sim va har osilishda chiroqcha. */
function garlandSvg(width: number): string {
  const span = 46;
  const n = Math.max(2, Math.round(width / span));
  const step = width / n;
  let wire = 'M0 3';
  let bulbs = '';
  for (let i = 0; i < n; i++) {
    const x0 = i * step;
    const mid = x0 + step / 2;
    wire += ` Q${mid.toFixed(1)} 15 ${(x0 + step).toFixed(1)} 3`;
    const c = (i % 4) + 1;
    const delay = ((i * 0.37) % 1.8).toFixed(2);
    bulbs += `<g class="ny-b" style="animation-delay:-${delay}s" transform="translate(${mid.toFixed(1)} 9)">
<rect x="-1.8" y="0" width="3.6" height="3.2" rx=".8" fill="var(--ny-wire)"/>
<ellipse cx="0" cy="8" rx="3.6" ry="5.2" fill="var(--ny-bulb-${String(c)})" style="filter:drop-shadow(0 0 3px var(--ny-bulb-${String(c)}))"/>
<ellipse cx="-1.2" cy="6.2" rx="1" ry="1.8" fill="var(--ny-snow-hi)"/></g>`;
  }
  return `<svg viewBox="0 0 ${width.toFixed(1)} 26" aria-hidden="true"><path d="${wire}" fill="none" stroke="var(--ny-wire)" stroke-width="1.6" stroke-linecap="round"/>${bulbs}</svg>`;
}

function visible(r: DOMRect): boolean {
  return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight;
}

/**
 * Element ustini boshqa qatlam (dialog, menyu, parda) yopib turibdimi. Faqat `position: fixed`
 * qatlam hisoblanadi — sahifa ichidagi bezak (dog'lar, fon) hisobga olinmaydi.
 */
function covered(el: Element, r: DOMRect): boolean {
  const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
  const y = Math.min(innerHeight - 1, Math.max(0, r.top + Math.min(r.height / 2, 10)));
  const hit = document.elementFromPoint(x, y);
  if (!hit || hit === el || el.contains(hit) || hit.contains(el)) return false;
  for (let n: Element | null = hit; n && n !== document.body; n = n.parentElement) {
    if (n.contains(el)) return false;
    if (getComputedStyle(n).position === 'fixed') return true;
  }
  return false;
}

/** Bezakni yoqadi; qaytgan funksiya hammasini olib tashlaydi. */
export function startNewYear(opts: NewYearOptions): () => void {
  if (typeof document === 'undefined' || document.getElementById(ROOT_ID)) return () => undefined;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = ROOT_ID;
  root.setAttribute('aria-hidden', 'true');
  document.body.appendChild(root);

  /* ── qor ── */
  const canvas = reduce ? null : document.createElement('canvas');
  const ctx = canvas?.getContext('2d') ?? null;
  if (canvas) root.appendChild(canvas);
  const sprite = document.createElement('canvas');
  const flakes: Flake[] = [];
  let W = 0;
  let H = 0;
  let dpr = 1;
  const paintSprite = () => {
    sprite.width = sprite.height = 32;
    const g = sprite.getContext('2d');
    if (!g) return;
    const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, css('--ny-snow'));
    grd.addColorStop(0.45, css('--ny-snow'));
    grd.addColorStop(0.7, css('--ny-snow-glow'));
    grd.addColorStop(1, css('--ny-clear'));
    g.fillStyle = grd;
    g.fillRect(0, 0, 32, 32);
  };
  const resize = () => {
    W = innerWidth;
    H = innerHeight;
    dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    const want = Math.round(Math.min(70, Math.max(18, (W * H) / 22000)));
    while (flakes.length < want) flakes.push(newFlake(true));
    flakes.length = want;
    garW = -1;
    safe = -1;
  };
  const newFlake = (anywhere: boolean): Flake => {
    const r = 1.2 + Math.random() * 2.4;
    return {
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : -10,
      r,
      vy: 14 + r * 11 + Math.random() * 10,
      amp: 8 + Math.random() * 22,
      ph: Math.random() * Math.PI * 2,
      w: 0.4 + Math.random() * 0.9,
      a: 0.55 + Math.random() * 0.45,
    };
  };

  /* ── qalpoqlar, yulduzchalar, gulchambar ── */
  let tracked: Tracked[] = [];
  const stars: HTMLDivElement[] = [];
  for (let i = 0; i < 3; i++) {
    const s = document.createElement('div');
    s.className = 'ny-star';
    s.style.animationDelay = `-${String(i * 0.8)}s`;
    s.innerHTML = STAR;
    s.style.display = 'none';
    root.appendChild(s);
    stars.push(s);
  }
  const gar = document.createElement('div');
  gar.className = 'ny-gar';
  gar.style.display = 'none';
  root.appendChild(gar);
  let garW = -1;
  let header: Element | null = null;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;top:env(safe-area-inset-top,0px);height:0;width:0';
  root.appendChild(probe);
  let safe = -1;
  const safeTop = () => {
    if (safe < 0) safe = Math.max(0, probe.getBoundingClientRect().top - 2);
    return safe;
  };

  const scan = () => {
    const found: { el: Element; kind: Tracked['kind'] }[] = [];
    document.querySelectorAll(opts.logos).forEach((el) => {
      if (visible(el.getBoundingClientRect())) found.push({ el, kind: 'logo' });
    });
    const chipEls = new Set<Element>();
    const take = (el: Element, explicit: boolean) => {
      if (chipEls.size >= MAX_CHIPS || chipEls.has(el)) return;
      const r = el.getBoundingClientRect();
      const ok = explicit
        ? r.width >= 30 && r.width <= 160 && r.height <= 64
        : r.width >= 30 && r.width <= 64 && Math.abs(r.width - r.height) <= 10;
      if (ok && visible(r) && r.top < 110 && !found.some((f) => f.el.contains(el))) {
        chipEls.add(el);
      }
    };
    if (opts.chips) {
      document.querySelectorAll(opts.chips).forEach((el) => {
        take(el, true);
      });
    }
    document.querySelectorAll(`${opts.chipScope} button, ${opts.chipScope} a`).forEach((el) => {
      take(el, false);
    });
    chipEls.forEach((el) => {
      const r = el.getBoundingClientRect();
      found.push({ el, kind: r.width > r.height * 1.4 ? 'pill' : 'chip' });
    });
    // eskilari: yo'qolganlarini olib tashlash, yangilarini qo'shish
    const next: Tracked[] = [];
    for (const f of found) {
      const old = tracked.find((t) => t.el === f.el);
      if (old) {
        next.push(old);
        continue;
      }
      const node = document.createElement('div');
      node.className = 'ny-cap';
      node.innerHTML = f.kind === 'chip' ? CHIP_CAP : LOGO_CAP;
      root.appendChild(node);
      next.push({ el: f.el, node, kind: f.kind });
    }
    for (const t of tracked) if (!next.includes(t)) t.node.remove();
    tracked = next;
    header = null;
    for (const h of Array.from(document.querySelectorAll(opts.headers))) {
      const r = h.getBoundingClientRect();
      if (visible(r) && r.top <= 4 && r.height < 260 && r.width > 200) {
        header = h;
        break;
      }
    }
  };

  let lastCover = 0;
  const place = (now: number) => {
    const checkCover = now - lastCover > 250;
    if (checkCover) lastCover = now;
    let logoRect: DOMRect | null = null;
    for (const t of tracked) {
      const r = t.el.getBoundingClientRect();
      if (!visible(r) || (checkCover && covered(t.el, r))) {
        if (checkCover || !visible(r)) t.node.style.display = 'none';
        continue;
      }
      if (checkCover) t.node.style.display = '';
      if (t.node.style.display === 'none') continue;
      if (t.kind === 'logo') {
        const w = r.width * 0.86;
        const h = Math.min(18, Math.max(9, w * 0.2));
        t.node.style.width = `${w.toFixed(1)}px`;
        t.node.style.height = `${h.toFixed(1)}px`;
        t.node.style.transform = `translate(${(r.left + r.width * 0.07).toFixed(1)}px,${(r.top - h * 0.5).toFixed(1)}px)`;
        logoRect ??= r;
      } else if (t.kind === 'pill') {
        const w = r.width * 0.84;
        const h = Math.min(14, r.height * 0.42);
        t.node.style.width = `${w.toFixed(1)}px`;
        t.node.style.height = `${h.toFixed(1)}px`;
        t.node.style.transform = `translate(${(r.left + r.width * 0.08).toFixed(1)}px,${(r.top - h * 0.55).toFixed(1)}px)`;
      } else {
        const w = r.width * 0.98;
        const h = Math.min(w * 0.6, r.height * 0.8);
        t.node.style.width = `${w.toFixed(1)}px`;
        t.node.style.height = `${h.toFixed(1)}px`;
        t.node.style.transform = `translate(${(r.left + r.width * 0.01).toFixed(1)}px,${(r.top - h * 0.22).toFixed(1)}px)`;
      }
    }
    // yulduzchalar — birinchi logo atrofida
    const pts: [number, number][] = logoRect
      ? [
          [logoRect.left - 6, logoRect.top + 4],
          [logoRect.right + 4, logoRect.top + logoRect.height * 0.35],
          [logoRect.left + logoRect.width * 0.55, logoRect.bottom + 3],
        ]
      : [];
    stars.forEach((s, i) => {
      const p = pts[i];
      if (!p) {
        s.style.display = 'none';
        return;
      }
      s.style.display = '';
      s.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px)`;
    });
    // gulchambar
    const hr = header?.getBoundingClientRect();
    if (header && hr && visible(hr) && !(checkCover && covered(header, hr))) {
      const w = Math.round(hr.width);
      if (w !== garW) {
        garW = w;
        gar.innerHTML = garlandSvg(w);
        gar.style.width = `${String(w)}px`;
      }
      gar.style.display = '';
      gar.style.transform = `translate(${hr.left.toFixed(1)}px,${(hr.bottom - 4).toFixed(1)}px)`;
    } else if (!header) {
      // sarlavha yo'q (bosh sahifa) — ekran tepasiga, holat paneli ostiga osiladi
      if (garW !== W) {
        garW = W;
        gar.innerHTML = garlandSvg(W);
        gar.style.width = `${String(W)}px`;
      }
      gar.style.display = '';
      gar.style.transform = `translate(0px,${String(safeTop())}px)`;
    } else if (checkCover) {
      gar.style.display = 'none';
    }
  };

  /* ── kadrlar ── */
  let raf = 0;
  let prev = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, prev ? (now - prev) / 1000 : 0);
    prev = now;
    place(now);
    if (!ctx || !canvas) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const t = now / 1000;
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      if (!f) continue;
      f.y += f.vy * dt;
      if (f.y > H + 10) flakes[i] = newFlake(false);
      const x = f.x + Math.sin(t * f.w + f.ph) * f.amp;
      const s = f.r * 3.2;
      ctx.globalAlpha = f.a;
      ctx.drawImage(sprite, x - s / 2, f.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  };
  const onVis = () => {
    cancelAnimationFrame(raf);
    prev = 0;
    if (!document.hidden) raf = requestAnimationFrame(frame);
  };

  paintSprite();
  resize();
  scan();
  const scanTimer = setInterval(scan, 600);
  // mavzu almashsa — qor rangi
  const themeObs = new MutationObserver(paintSprite);
  themeObs.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'class'],
  });
  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVis);
  raf = requestAnimationFrame(frame);

  /* ── tabrik (kuniga bir marta) ── */
  let hiTimer = 0;
  if (opts.greeting) {
    const key = opts.storageKey ?? 'ny-greet';
    const today = new Date().toISOString().slice(0, 10);
    let seen = '';
    try {
      seen = localStorage.getItem(key) ?? '';
    } catch {
      // private rejim — har safar ko'rinadi
    }
    if (seen !== today) {
      const hi = document.createElement('div');
      hi.className = 'ny-hi';
      hi.innerHTML = TREE;
      const tx = document.createElement('span');
      tx.textContent = opts.greeting;
      hi.appendChild(tx);
      root.appendChild(hi);
      hiTimer = window.setTimeout(() => {
        hi.classList.add('on');
        hiTimer = window.setTimeout(() => {
          hi.classList.remove('on');
          hiTimer = window.setTimeout(() => {
            hi.remove();
          }, 600);
        }, 4500);
      }, 900);
      try {
        localStorage.setItem(key, today);
      } catch {
        // e'tiborsiz
      }
    }
  }

  return () => {
    cancelAnimationFrame(raf);
    clearInterval(scanTimer);
    clearTimeout(hiTimer);
    themeObs.disconnect();
    removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', onVis);
    root.remove();
    style.remove();
  };
}

/** Kelayotgan (dekabrda) yoki joriy (yanvar-fevral) yil — tabrik uchun. */
export function newYearNumber(now = new Date()): number {
  return now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
}

const GREETING: Record<string, string> = {
  uz: 'Yangi {y}-yil muborak!',
  'uz-Cyrl': 'Янги {y} йил муборак!',
  ru: 'С Новым {y} годом!',
};

/** Ilovalar (AppLayout) uchun: logo, sarlavha va uning tugmalari. */
export function startAppNewYear(lang: string): () => void {
  const text = (GREETING[lang] ?? GREETING.uz ?? '').replace('{y}', String(newYearNumber()));
  return startNewYear({
    logos: 'img[data-ny="logo"]',
    headers: 'header',
    chipScope: 'body',
    greeting: text,
  });
}
