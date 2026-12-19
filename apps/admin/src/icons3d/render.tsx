import { useId, type SVGProps } from 'react';

/**
 * B87: admin ilovasining 3D ikonkalari (mijoz tasdiqlagan namunalar, 2026-12-19).
 * `lucide-react` va `@barff/ui` Icon.* importlari admin build'ida (vite.config.ts `icons3d`
 * plagini) shu komponentlarga almashadi — boshqa 4 ilova o'zgarmaydi.
 * Har ikonka faqat belgi shaklini (lucide geometriyasi) saqlaydi; 3D qobiq shu yerda bitta.
 * Ranglar — `design/tokens.css` dagi `--tile-*` tokenlari.
 */
export type Tone3D =
  'blue' | 'teal' | 'green' | 'amber' | 'red' | 'violet' | 'pink' | 'indigo' | 'sky' | 'slate';
/** t — plitka, b — plitkasiz bo'rtiq belgi (kichik boshqaruv belgilari), c — ixcham doira. */
export type Kind3D = 't' | 'b' | 'c';

export interface Icon3DProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  size?: number | string;
  title?: string;
}

const VIEW: Record<Kind3D, string> = { t: '6 5 84 84', b: '8 8 80 80', c: '19 17 58 58' };
const W = 'var(--tile-glyph)';

const stops = (a: string, b: string, oa = 1, ob = 1) =>
  `<stop offset="0" style="stop-color:${a};stop-opacity:${String(oa)}"/><stop offset="1" style="stop-color:${b};stop-opacity:${String(ob)}"/>`;
const grad = (id: string, s: string, x1 = '0', y1 = '0', x2 = '0') =>
  `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="1">${s}</linearGradient>`;
const blur = (id: string, d: number) =>
  `<filter id="${id}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="${String(d)}"/></filter>`;
/** Belgi qatlami: `tr` — siljish/masshtab, `c` — chiziq rangi, `w` — qalinlik. */
const layer = (tr: string, c: string, w: number, body: string, extra = '', shift = '') =>
  `<g transform="${tr}" style="color:${c};stroke:${c}" stroke-width="${String(w)}"${extra}>${shift ? `<g transform="translate(${shift})">${body}</g>` : body}</g>`;
const glyphs = (inner: string) =>
  `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;

function markup(kind: Kind3D, tone: Tone3D, body: string, id: string): string {
  const c1 = `var(--tile-${tone}-1)`;
  const c2 = `var(--tile-${tone}-2)`;
  const c3 = `var(--tile-${tone}-3)`;
  if (kind === 'b') {
    const t = tone === 'slate' ? 'blue' : tone;
    const b1 = `var(--tile-${t}-1)`;
    const b2 = `var(--tile-${t}-2)`;
    const b3 = `var(--tile-${t}-3)`;
    const tr = 'translate(12 10) scale(3)';
    return (
      `<defs>${grad(`${id}g`, stops(b1, b2))}${blur(`${id}d`, 1.6)}</defs>` +
      glyphs(
        layer(tr, b3, 2.4, body, ` opacity=".45" filter="url(#${id}d)"`, '.4 1.2') +
          layer(tr, b3, 2.2, body, '', '0 .55') +
          `<g transform="${tr}" style="color:${W}" stroke="url(#${id}g)" stroke-width="2.2">${body}</g>` +
          layer(tr, W, 0.55, body, ' opacity=".55"', '-.25 -.35'),
      )
    );
  }
  if (kind === 'c') {
    const tr = 'translate(33 31) scale(1.25)';
    return (
      `<defs>${grad(`${id}t`, stops(c1, c2), '.2', '0', '.8')}${grad(`${id}h`, stops(W, W, 0.6, 0))}${blur(`${id}f`, 2.4)}</defs>` +
      `<ellipse cx="48" cy="69" rx="19" ry="3.5" style="fill:${c3}" opacity=".45" filter="url(#${id}f)"/>` +
      `<circle cx="48" cy="49" r="22" style="fill:${c3}"/><circle cx="48" cy="46" r="22" fill="url(#${id}t)"/>` +
      `<ellipse cx="48" cy="36" rx="15" ry="9" fill="url(#${id}h)"/>` +
      `<circle cx="48" cy="46" r="21.3" fill="none" style="stroke:${W}" stroke-opacity=".4" stroke-width="1"/>` +
      glyphs(layer(tr, c3, 2.6, body, ' opacity=".8"', '0 .7') + layer(tr, W, 2.4, body))
    );
  }
  // Belgi plitkaning ~70% — kichik o'lchamda (16–20 px) ham o'qiladi.
  const tr = 'translate(16.8 11.8) scale(2.6)';
  return (
    `<defs>${grad(`${id}t`, stops(c1, c2), '.15', '0', '.85')}${grad(`${id}s`, stops(c2, c3))}` +
    `${grad(`${id}h`, stops(W, W, 0.55, 0))}${grad(`${id}g`, stops(W, c1, 1, 0.9))}` +
    `<radialGradient id="${id}r" cx=".25" cy=".15" r=".6">${stops(W, W, 0.45, 0)}</radialGradient>` +
    `${blur(`${id}f`, 3.2)}${blur(`${id}d`, 1.1)}</defs>` +
    `<ellipse cx="48" cy="88" rx="32" ry="5" style="fill:${c3}" opacity=".45" filter="url(#${id}f)"/>` +
    `<rect x="8" y="12" width="80" height="74" rx="22" fill="url(#${id}s)"/>` +
    `<rect x="8" y="6" width="80" height="74" rx="22" fill="url(#${id}t)"/>` +
    `<rect x="8" y="6" width="80" height="74" rx="22" fill="url(#${id}r)"/>` +
    `<path d="M30 8.5h36a19.5 19.5 0 0 1 19.5 19.5v2c-12 6-26 8-37.5 8S22 36 10.5 30v-2A19.5 19.5 0 0 1 30 8.5z" fill="url(#${id}h)"/>` +
    `<rect x="9" y="7" width="78" height="72" rx="21" fill="none" style="stroke:${W}" stroke-opacity=".35" stroke-width="1.2"/>` +
    glyphs(
      layer(tr, c3, 2.6, body, ` opacity=".6" filter="url(#${id}d)"`, '.5 1.3') +
        layer(tr, c3, 2.2, body, ' opacity=".75"', '0 .8') +
        `<g transform="${tr}" style="color:${W}" stroke="url(#${id}g)" stroke-width="2.2">${body}</g>`,
    )
  );
}

const esc = (s: string) => s.replace(/[<>&]/g, (c) => `&#${String(c.charCodeAt(0))};`);

/** 3D ikonka komponenti: lucide va `Icon.*` bilan bir xil props (size, className, title, aria-*). */
export function mk(name: string, kind: Kind3D, tone: Tone3D, body: string) {
  function Icon3D({ size = 24, title, className, ...props }: Icon3DProps) {
    const id = `i3${useId().replace(/[^\w-]/g, '')}`;
    const label = title ?? props['aria-label'];
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox={VIEW[kind]}
        role={label ? 'img' : undefined}
        aria-hidden={label ? undefined : true}
        focusable="false"
        data-icon3d={kind}
        className={className ? `lucide lucide-${name} ${className}` : `lucide lucide-${name}`}
        {...props}
        dangerouslySetInnerHTML={{
          __html: (title ? `<title>${esc(title)}</title>` : '') + markup(kind, tone, body, id),
        }}
      />
    );
  }
  Icon3D.displayName = name;
  return Icon3D;
}
