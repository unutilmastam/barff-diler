import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import data from './icons.gen.json';
import { mk, type Kind3D, type Tone3D } from './render';

const Pencil = mk('pencil', 'c', 'indigo', '<path d="M1 1h2"/>');
const Truck = mk('truck', 't', 'teal', '<path d="M1 1h2"/>');

describe('B87: admin 3D ikonkalari', () => {
  it('lucide kabi: className, size, aria-hidden; har nusxada noyob gradient id', () => {
    const { container } = render(
      <>
        <Truck className="size-5" />
        <Truck size={32} />
        <Pencil aria-label="Tahrirlash" />
      </>,
    );
    const svgs = container.querySelectorAll('svg');
    expect(svgs).toHaveLength(3);
    const [a, b, c] = [...svgs];
    expect(a?.getAttribute('class')).toBe('lucide lucide-truck size-5');
    expect(a?.getAttribute('aria-hidden')).toBe('true');
    expect(a?.dataset.icon3d).toBe('t');
    expect(b?.getAttribute('width')).toBe('32');
    expect(c?.getAttribute('role')).toBe('img');
    expect(c?.hasAttribute('aria-hidden')).toBe(false);
    const ids = [...container.querySelectorAll('linearGradient')].map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Ranglar faqat tokenlardan.
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  it("ro'yxat: barcha ikonkalar to'g'ri tur va rang bilan", () => {
    const kinds = new Set<Kind3D>(['t', 'b', 'c']);
    const tones = new Set<Tone3D>([
      'blue',
      'teal',
      'green',
      'amber',
      'red',
      'violet',
      'pink',
      'indigo',
      'sky',
      'slate',
    ]);
    const rows = [...Object.values(data.lucide), ...Object.values(data.barff)];
    expect(rows.length).toBeGreaterThan(150);
    for (const [file, kind, tone, body] of rows) {
      expect(file).toMatch(/^[a-z0-9-]+$/);
      expect(kinds.has(kind as Kind3D)).toBe(true);
      expect(tones.has(tone as Tone3D)).toBe(true);
      expect(body).toMatch(/^</);
    }
    expect(data.lucide.Pencil[1]).toBe('c');
    expect(data.lucide.X[1]).toBe('b');
  });
});
