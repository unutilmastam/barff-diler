import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

/** Ilovalar va core testlari uchun umumiy jsdom sozlamasi. */
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-theme');
});

if (typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

class ResizeObserverStub {
  observe() {
    /* no-op */
  }
  unobserve() {
    /* no-op */
  }
  disconnect() {
    /* no-op */
  }
}

function polyfill(target: object, key: string, value: unknown) {
  if (!(key in target)) Object.defineProperty(target, key, { value, writable: true });
}

polyfill(globalThis, 'ResizeObserver', ResizeObserverStub);
polyfill(Element.prototype, 'scrollIntoView', () => undefined);
polyfill(Element.prototype, 'hasPointerCapture', () => false);
polyfill(Element.prototype, 'releasePointerCapture', () => undefined);
polyfill(window, 'scrollTo', () => undefined);
