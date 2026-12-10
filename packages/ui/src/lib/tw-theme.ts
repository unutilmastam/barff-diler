/**
 * styles/theme.css dagi Tailwind tokenlari ro'yxati — tailwind-merge ziddiyatli klasslarni
 * to'g'ri birlashtirishi uchun. theme.css o'zgarsa, bu ham yangilanadi (tw-theme.test.ts tekshiradi).
 */
const STATUS = [
  'new',
  'confirmed',
  'picking',
  'issue',
  'ready',
  'assigned',
  'accepted',
  'way',
  'done',
  'failed',
  'rejected',
  'cancelled',
] as const;

export const THEME_COLORS: readonly string[] = [
  'transparent',
  'current',
  ...['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'].map(
    (s) => `brf-${s}`,
  ),
  ...['granat', 'apelsin', 'olcha', 'shaftoli', 'olma', 'multifrukt', 'qulupnay'].map(
    (j) => `juice-${j}`,
  ),
  'sidebar-border',
  'sidebar-fg',
  'sidebar-muted',
  'sidebar-hover',
  'sidebar-active-fg',
  'bg',
  'bg-elevated',
  'surface',
  'surface-2',
  'surface-3',
  'border',
  'border-strong',
  'overlay',
  'primary',
  'primary-hover',
  'primary-press',
  'primary-soft',
  'primary-ring',
  'on-primary',
  'on-status',
  'success',
  'success-soft',
  'warning',
  'warning-soft',
  'danger',
  'danger-soft',
  'info',
  'info-soft',
  'fg',
  'fg-2',
  'fg-3',
  'fg-inverse',
  ...STATUS.flatMap((s) => [`st-${s}`, `st-${s}-bg`]),
  ...['paid', 'cash', 'credit'].flatMap((p) => [`pay-${p}`, `pay-${p}-bg`]),
];

export const THEME_FONT_SIZES = ['xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl'] as const;
export const THEME_SHADOWS = [
  'xs',
  'sm',
  'md',
  'lg',
  'xl',
  'primary',
  'glow-green',
  'glow-blue',
  'glow-purple',
  'glow-orange',
  'glow-red',
  'glow-teal',
  'tabbar',
  'inset',
  'ring',
  'sidebar-active',
] as const;
export const THEME_RADII = ['xs', 'sm', 'md', 'lg', 'xl', 'full'] as const;
