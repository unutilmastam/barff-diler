import type { CustomizationConfig } from '@yandex/ymaps3-types';
import type { ResolvedTheme } from '../theme/theme';

/**
 * Xarita stili — ranglar kodda yozilmaydi, `design/tokens.css` o'zgaruvchilaridan
 * ish vaqtida o'qiladi (CLAUDE.md §9). Tema `<html data-theme>` orqali almashadi.
 */
function token(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value === '' ? null : value;
}

export function mapCustomization(theme: ResolvedTheme): CustomizationConfig {
  const land = token(theme === 'dark' ? '--bg' : '--surface-2');
  const water = token('--info-soft');
  const park = token(theme === 'dark' ? '--surface-3' : '--brf-100');
  const road = token(theme === 'dark' ? '--surface-3' : '--surface');
  const label = token('--text-2');
  const items: CustomizationConfig = [];
  if (land)
    items.push({
      tags: { any: ['landscape', 'admin'] },
      elements: 'geometry',
      stylers: [{ color: land }],
    });
  if (water && theme === 'light')
    items.push({ tags: { any: ['water'] }, elements: 'geometry', stylers: [{ color: water }] });
  if (park)
    items.push({
      tags: { any: ['park', 'national_park', 'vegetation'] },
      elements: 'geometry',
      stylers: [{ color: park }],
    });
  if (road)
    items.push({ tags: { any: ['road'] }, elements: 'geometry.fill', stylers: [{ color: road }] });
  if (label) items.push({ elements: 'label.text.fill', stylers: [{ color: label }] });
  // Keraksiz POI'lar — magazin markerlari ko'rinib tursin.
  items.push({ tags: { any: ['poi'] }, elements: 'label.icon', stylers: [{ visibility: 'off' }] });
  return items;
}

/**
 * Gibrid: sxema qatlamidan faqat yo'llar va nomlar qoladi (yer, suv, bino — shaffof),
 * ostida sputnik surati ko'rinadi.
 */
export function hybridCustomization(): CustomizationConfig {
  const light = token('--on-primary');
  const items: CustomizationConfig = [
    {
      tags: {
        any: [
          'landscape',
          'land',
          'water',
          'park',
          'national_park',
          'vegetation',
          'urban_area',
          'terrain',
          'structure',
          'building',
          'admin',
        ],
      },
      elements: 'geometry',
      stylers: [{ visibility: 'off' }],
    },
    { tags: { any: ['road'] }, elements: 'geometry', stylers: [{ opacity: 0.6 }] },
    { tags: { any: ['poi'] }, elements: 'label.icon', stylers: [{ visibility: 'off' }] },
  ];
  if (light) items.push({ elements: 'label.text.fill', stylers: [{ color: light }] });
  return items;
}
