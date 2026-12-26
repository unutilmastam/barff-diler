import { applyTheme, readStoredTheme, resolveTheme } from './theme';

/**
 * S4: ilova dizayni. `classic` — asosiy; `soft` — yumshoq (neumorfizm, qizil urg'u);
 * B114: `soft-classic` — "Klassik silliq": yumshoq shakl, ilovaning klassik ranglari (Agent).
 * Har birida kunduzgi va tungi rejim ishlaydi. `<html data-design="...">` — tokens.css, soft.css.
 * Barcha ilovalar bitta domenda — tanlov va SMY ruxsati ilova bo'yicha alohida saqlanadi
 * (`barff-design:diler`); yo'l ildizida (testlar) — kalit qo'shimchasiz.
 */
export type DesignMode = 'classic' | 'soft' | 'soft-classic';

export const DESIGN_MODES: readonly DesignMode[] = ['classic', 'soft', 'soft-classic'];
export const DESIGN_STORAGE_KEY = 'barff-design';
export const DESIGN_ACCESS_KEY = 'barff-design-access';

/** SMY Control ruxsati — shu ilovada qaysi dizaynlar yoqilgan. */
export interface DesignAccess {
  classic: boolean;
  soft: boolean;
  softClassic: boolean;
}

const ACCESS_EVENT = 'barff-design-access';
const ALL: DesignAccess = { classic: true, soft: true, softClassic: false };
const FIELD: Record<DesignMode, keyof DesignAccess> = {
  classic: 'classic',
  soft: 'soft',
  'soft-classic': 'softClassic',
};

function scoped(base: string): string {
  const app = location.pathname.split('/')[1] ?? '';
  return /^[a-z]+$/.test(app) ? `${base}:${app}` : base;
}

export function isDesignMode(value: unknown): value is DesignMode {
  return value === 'classic' || value === 'soft' || value === 'soft-classic';
}

export function readStoredDesign(): DesignMode {
  try {
    const v =
      localStorage.getItem(scoped(DESIGN_STORAGE_KEY)) ?? localStorage.getItem(DESIGN_STORAGE_KEY);
    return isDesignMode(v) ? v : 'classic';
  } catch {
    return 'classic';
  }
}

export function applyDesign(mode: DesignMode): void {
  const root = document.documentElement;
  if (mode === 'classic') delete root.dataset.design;
  else root.dataset.design = mode;
  // Holat qatori rangi (theme-color) yangi sarlavha foniga moslanadi.
  applyTheme(resolveTheme(readStoredTheme()));
}

export function storeDesign(mode: DesignMode): void {
  try {
    localStorage.setItem(scoped(DESIGN_STORAGE_KEY), mode);
  } catch {
    // xususiy rejim — saqlab bo'lmasa ham shu seansda ishlaydi
  }
}

function anyOn(a: DesignAccess): boolean {
  return a.classic || a.soft || a.softClassic;
}

export function readDesignAccess(): DesignAccess {
  try {
    const raw = localStorage.getItem(scoped(DESIGN_ACCESS_KEY));
    if (!raw) return ALL;
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return ALL;
    const a: DesignAccess = {
      classic: 'classic' in v && v.classic === true,
      soft: 'soft' in v && v.soft === true,
      softClassic: 'softClassic' in v && v.softClassic === true,
    };
    return anyOn(a) ? a : ALL;
  } catch {
    return ALL;
  }
}

/** Shu ilovada yoqilgan dizaynlar (tartib bilan). */
export function allowedDesigns(access: DesignAccess = readDesignAccess()): DesignMode[] {
  return DESIGN_MODES.filter((m) => access[FIELD[m]]);
}

/** Tanlangan dizayn ruxsat etilmagan bo'lsa — birinchi yoqilgan dizayn. */
export function effectiveDesign(
  choice: DesignMode = readStoredDesign(),
  access: DesignAccess = readDesignAccess(),
): DesignMode {
  return access[FIELD[choice]] ? choice : (allowedDesigns(access)[0] ?? 'classic');
}

/** Bir nechta dizayn yoqilgan — foydalanuvchi tanlay oladi. */
export function canChooseDesign(access: DesignAccess = readDesignAccess()): boolean {
  return allowedDesigns(access).length > 1;
}

/** SMY ruxsati keldi (obuna holati bilan): saqlash va darhol qo'llash. */
export function setDesignAccess(access: DesignAccess): void {
  const next = anyOn(access) ? access : ALL;
  const prev = readDesignAccess();
  if (
    prev.classic === next.classic &&
    prev.soft === next.soft &&
    prev.softClassic === next.softClassic
  )
    return;
  try {
    localStorage.setItem(scoped(DESIGN_ACCESS_KEY), JSON.stringify(next));
  } catch {
    // saqlab bo'lmasa ham shu seansda qo'llanadi
  }
  applyDesign(effectiveDesign(readStoredDesign(), next));
  window.dispatchEvent(new Event(ACCESS_EVENT));
}

export function onDesignAccessChange(cb: () => void): () => void {
  window.addEventListener(ACCESS_EVENT, cb);
  return () => {
    window.removeEventListener(ACCESS_EVENT, cb);
  };
}

/** Birinchi chizishdan oldin (main.tsx) — dizayn "sakrab" almashmasligi uchun. */
export function initDesign(): void {
  applyDesign(effectiveDesign());
}
