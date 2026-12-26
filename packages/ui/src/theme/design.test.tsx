import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DesignToggle } from './DesignToggle';
import {
  DESIGN_ACCESS_KEY,
  DESIGN_STORAGE_KEY,
  applyDesign,
  effectiveDesign,
  initDesign,
  readStoredDesign,
  setDesignAccess,
} from './design';

const labels = { group: 'Dizayn', classic: 'Klassik', soft: 'Yumshoq' };

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.design;
});

describe('S4: dizayn tanlovi', () => {
  it('standart — klassik, data-design yo‘q', () => {
    expect(readStoredDesign()).toBe('classic');
    initDesign();
    expect(document.documentElement.dataset.design).toBeUndefined();
  });

  it('noto‘g‘ri qiymat klassikka qaytadi', () => {
    localStorage.setItem(DESIGN_STORAGE_KEY, 'neon');
    expect(readStoredDesign()).toBe('classic');
  });

  it('yumshoq tanlansa <html data-design="soft"> va saqlanadi', () => {
    render(<DesignToggle labels={labels} />);
    fireEvent.click(screen.getByRole('radio', { name: /Yumshoq/ }));
    expect(document.documentElement.dataset.design).toBe('soft');
    expect(localStorage.getItem(DESIGN_STORAGE_KEY)).toBe('soft');
    fireEvent.click(screen.getByRole('radio', { name: /Klassik/ }));
    expect(document.documentElement.dataset.design).toBeUndefined();
    expect(localStorage.getItem(DESIGN_STORAGE_KEY)).toBeNull();
  });

  it('applyDesign soft — qayta yuklanganda ham tiklanadi', () => {
    localStorage.setItem(DESIGN_STORAGE_KEY, 'soft');
    initDesign();
    expect(document.documentElement.dataset.design).toBe('soft');
    applyDesign('classic');
    expect(document.documentElement.dataset.design).toBeUndefined();
  });
});

describe('B113: SMY dizayn ruxsati', () => {
  it('faqat yumshoq yoqilgan — tanlov klassik bo‘lsa ham yumshoq qo‘llanadi, tanlov yashiriladi', () => {
    render(<DesignToggle labels={labels} />);
    expect(screen.getByRole('radio', { name: /Yumshoq/ })).toBeTruthy();
    act(() => {
      setDesignAccess({ classic: false, soft: true });
    });
    expect(document.documentElement.dataset.design).toBe('soft');
    expect(screen.queryByRole('radio', { name: /Yumshoq/ })).toBeNull();
    expect(JSON.parse(localStorage.getItem(DESIGN_ACCESS_KEY) ?? '{}')).toEqual({
      classic: false,
      soft: true,
    });
  });

  it('faqat klassik — yumshoq tanlangan qurilmada ham klassik, qayta ochilganda ham', () => {
    localStorage.setItem(DESIGN_STORAGE_KEY, 'soft');
    initDesign();
    expect(document.documentElement.dataset.design).toBe('soft');
    setDesignAccess({ classic: true, soft: false });
    expect(document.documentElement.dataset.design).toBeUndefined();
    delete document.documentElement.dataset.design;
    initDesign();
    expect(document.documentElement.dataset.design).toBeUndefined();
    // Foydalanuvchi tanlovi o'chmaydi — SMY yana ruxsat bersa qaytadi.
    expect(readStoredDesign()).toBe('soft');
    setDesignAccess({ classic: true, soft: true });
    expect(localStorage.getItem(DESIGN_ACCESS_KEY)).toBeNull();
    expect(document.documentElement.dataset.design).toBe('soft');
  });

  it('ikkalasi o‘chiq yoki buzilgan qiymat — hammasi yoqilgan deb olinadi', () => {
    localStorage.setItem(DESIGN_ACCESS_KEY, '{"classic":false,"soft":false}');
    expect(effectiveDesign('soft')).toBe('soft');
    localStorage.setItem(DESIGN_ACCESS_KEY, 'buzuq');
    expect(effectiveDesign('classic')).toBe('classic');
  });
});
