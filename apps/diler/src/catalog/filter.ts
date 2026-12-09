import { JUICE_FLAVORS, isJuiceFlavor, type CatalogProduct, type Category } from '@barff/shared';

export type CatalogFilter =
  | { kind: 'all' }
  | { kind: 'category'; slug: string }
  | { kind: 'flavor'; flavor: string }
  /** "Oldingi buyurtmalar" — magazin ko'p oladiganlar (docs/13 §3, B oqim). */
  | { kind: 'frequent' };

/** Qidiruv uchun: kichik harf, apostrof turlari bitta ('), ortiqcha bo'shliqsiz. */
export function normalize(text: string): string {
  return text
    .toLocaleLowerCase()
    .replace(/[‘’ʻʼ`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Mahsulot shu filtr va so'rovga mosmi (barcha tillardagi nom, ta'm nomi bo'yicha). */
export function matches(
  p: CatalogProduct,
  filter: CatalogFilter,
  query: string,
  flavorLabel: (f: string) => string,
): boolean {
  if (filter.kind === 'category' && p.category !== filter.slug) return false;
  if (filter.kind === 'flavor' && p.flavor !== filter.flavor) return false;
  const q = normalize(query);
  if (!q) return true;
  const hay = normalize([p.name.uz, p.name.uzCyrl, p.name.ru, flavorLabel(p.flavor)].join(' '));
  return q.split(' ').every((word) => hay.includes(word));
}

export interface FilterChip {
  key: string;
  filter: CatalogFilter;
  flavor?: string;
  label: string;
}

/** Chiplar: "Hammasi" + mahsuloti bor kategoriyalar + mavjud ta'mlar (ranglari bilan). */
export function buildChips(
  products: readonly CatalogProduct[],
  categories: readonly Category[],
  labels: { all: string; category: (c: Category) => string; flavor: (f: string) => string },
): FilterChip[] {
  const usedCategories = new Set(products.map((p) => p.category));
  const usedFlavors = new Set(products.map((p) => p.flavor));
  const flavors = [
    ...JUICE_FLAVORS.filter((f) => usedFlavors.has(f)),
    ...[...usedFlavors].filter((f) => !isJuiceFlavor(f)).sort(),
  ];
  return [
    { key: 'all', filter: { kind: 'all' }, label: labels.all },
    ...(usedCategories.size > 1
      ? categories
          .filter((c) => usedCategories.has(c.slug))
          .map<FilterChip>((c) => ({
            key: `c:${c.slug}`,
            filter: { kind: 'category', slug: c.slug },
            label: labels.category(c),
          }))
      : []),
    ...(flavors.length > 1
      ? flavors.map<FilterChip>((f) => ({
          key: `f:${f}`,
          filter: { kind: 'flavor', flavor: f },
          flavor: f,
          label: labels.flavor(f),
        }))
      : []),
  ];
}

export function filterKey(f: CatalogFilter): string {
  if (f.kind === 'category') return `c:${f.slug}`;
  if (f.kind === 'flavor') return `f:${f.flavor}`;
  if (f.kind === 'frequent') return 'frequent';
  return 'all';
}
