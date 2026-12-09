import { describe, expect, it } from 'vitest';
import { HEARTBEAT_MS, pointOf, shouldSend } from './duty';

const at = (ms: number, dLat = 0) => ({ at: ms, lat: 41.3 + dLat, lng: 69.25 });

describe('telefon GPS yuborish qoidasi (10 s / 30 m, 60 s yurak urishi)', () => {
  it('birinchi nuqta — darhol', () => {
    expect(shouldSend(null, at(0))).toBe(true);
  });
  it('10 s dan tez — yo‘q; 30 m dan ko‘p siljish — ha', () => {
    expect(shouldSend(at(0), at(5_000, 0.001))).toBe(false);
    expect(shouldSend(at(0), at(11_000, 0.001))).toBe(true);
  });
  it('turib qolsa — faqat daqiqada bir', () => {
    expect(shouldSend(at(0), at(20_000))).toBe(false);
    expect(shouldSend(at(0), at(HEARTBEAT_MS))).toBe(true);
  });
  it('pointOf: m/s → km/soat, yo‘nalish, aniqlik', () => {
    const pos = {
      timestamp: 1_000,
      coords: {
        latitude: 41.3,
        longitude: 69.25,
        accuracy: 12,
        speed: 10,
        heading: 370,
        altitude: null,
        altitudeAccuracy: null,
      },
    } as unknown as GeolocationPosition;
    expect(pointOf(pos)).toEqual({
      lat: 41.3,
      lng: 69.25,
      accuracyM: 12,
      t: 1_000,
      speedKmh: 36,
      course: 10,
    });
  });
});
