import { useEffect, useState } from 'react';
import type { Here } from './api';

export type HereState =
  | { status: 'locating' }
  | { status: 'ok'; here: Here & { accuracy: number } }
  | { status: 'unavailable' };

/**
 * Dilerning joylashuvi (yaqinlik tartibi uchun, docs/13 §5.1). Bir marta so'raladi;
 * rad etilsa — tartib oxirgi buyurtma bo'yicha (xato emas).
 */
export function useHere(enabled = true): HereState {
  const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator;
  const [state, setState] = useState<HereState>(() =>
    enabled && supported ? { status: 'locating' } : { status: 'unavailable' },
  );
  useEffect(() => {
    if (!enabled || !supported) return;
    let alive = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!alive) return;
        setState({
          status: 'ok',
          here: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
          },
        });
      },
      () => {
        if (alive) setState({ status: 'unavailable' });
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 120_000 },
    );
    return () => {
      alive = false;
    };
  }, [enabled, supported]);
  return state;
}
