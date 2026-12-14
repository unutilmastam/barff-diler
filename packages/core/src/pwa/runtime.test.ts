import { afterEach, describe, expect, it } from 'vitest';
import { blockPagePinchZoom } from './runtime';

describe('B24 (R8): ikki barmoq bilan kattalashtirish faqat xaritada', () => {
  let stop: (() => void) | null = null;
  afterEach(() => {
    stop?.();
    document.body.innerHTML = '';
  });

  const fire = (el: Element) => {
    const e = new Event('gesturestart', { bubbles: true, cancelable: true });
    el.dispatchEvent(e);
    return e.defaultPrevented;
  };

  it('ilova qismida bekor qilinadi, xarita ichida — yo‘q', () => {
    document.body.innerHTML =
      '<p id="text">Matn</p><div class="barff-map"><div id="tile"></div></div>';
    stop = blockPagePinchZoom();
    expect(fire(document.getElementById('text') as Element)).toBe(true);
    expect(fire(document.getElementById('tile') as Element)).toBe(false);
  });
});
