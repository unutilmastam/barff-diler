import { applyTheme, readStoredTheme, resolveTheme } from './theme';

/**
 * S4: ilova dizayni. `classic` — asosiy (oq kartalar, qizil urg'u); `soft` — yumshoq
 * (neumorfizm: bo'rtib chiqqan va ichiga botgan sirtlar, qizil urg'u). Har ikkalasida
 * kunduzgi va tungi rejim ishlaydi. `<html data-design="soft">` — tokens.css va soft.css.
 */
export type DesignMode = 'classic' | 'soft';

export const DESIGN_STORAGE_KEY = 'barff-design';

export function isDesignMode(value: unknown): value is DesignMode {
  return value === 'classic' || value === 'soft';
}

export function readStoredDesign(): DesignMode {
  try {
    const v = localStorage.getItem(DESIGN_STORAGE_KEY);
    return isDesignMode(v) ? v : 'classic';
  } catch {
    return 'classic';
  }
}

export function applyDesign(mode: DesignMode): void {
  const root = document.documentElement;
  if (mode === 'soft') root.dataset.design = 'soft';
  else delete root.dataset.design;
  // Holat qatori rangi (theme-color) yangi sarlavha foniga moslanadi.
  applyTheme(resolveTheme(readStoredTheme()));
}

export function storeDesign(mode: DesignMode): void {
  try {
    if (mode === 'classic') localStorage.removeItem(DESIGN_STORAGE_KEY);
    else localStorage.setItem(DESIGN_STORAGE_KEY, mode);
  } catch {
    // xususiy rejim — saqlab bo'lmasa ham shu seansda ishlaydi
  }
}

/**
 * B113: SMY Control ruxsati — shu ilovada qaysi dizaynlar yoqilgan. Oxirgi ma'lum qiymat
 * qurilmada saqlanadi (kirishdan oldin ham, internet bo'lmasa ham amal qiladi).
 */
export interface DesignAccess {
  classic: boolean;
  soft: boolean;
}

export const DESIGN_ACCESS_KEY = 'barff-design-access';
const ACCESS_EVENT = 'barff-design-access';
const ALL: DesignAccess = { classic: true, soft: true };

export function readDesignAccess(): DesignAccess {
  try {
    const raw = localStorage.getItem(DESIGN_ACCESS_KEY);
    if (!raw) return ALL;
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return ALL;
    const classic = 'classic' in v && v.classic === true;
    const soft = 'soft' in v && v.soft === true;
    return classic || soft ? { classic, soft } : ALL;
  } catch {
    return ALL;
  }
}

/** Tanlangan dizayn ruxsat etilmagan bo'lsa — yoqilgan yagona dizayn. */
export function effectiveDesign(
  choice: DesignMode = readStoredDesign(),
  access: DesignAccess = readDesignAccess(),
): DesignMode {
  if (access[choice]) return choice;
  return access.classic ? 'classic' : 'soft';
}

/** Ikkala dizayn yoqilgan — foydalanuvchi tanlay oladi. */
export function canChooseDesign(access: DesignAccess = readDesignAccess()): boolean {
  return access.classic && access.soft;
}

/** SMY ruxsati keldi (obuna holati bilan): saqlash va darhol qo'llash. */
export function setDesignAccess(access: DesignAccess): void {
  const next: DesignAccess = access.classic || access.soft ? access : ALL;
  const prev = readDesignAccess();
  if (prev.classic === next.classic && prev.soft === next.soft) return;
  try {
    if (next.classic && next.soft) localStorage.removeItem(DESIGN_ACCESS_KEY);
    else localStorage.setItem(DESIGN_ACCESS_KEY, JSON.stringify(next));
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
