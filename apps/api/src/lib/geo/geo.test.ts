import { describe, expect, it } from 'vitest';
import { countryOfIp, inUzbekistan, isPrivateIp } from './index';

describe('B95: geo', () => {
  it('IP → davlat', () => {
    // Ma'lumotdan birinchi manzillar (generator tekshiruvi).
    expect(countryOfIp('84.54.64.1')).toBe('UZ'); // Uzbektelecom bloki
    expect(countryOfIp('8.8.8.8')).toBeNull();
    expect(countryOfIp('77.88.8.8')).toBe('RU'); // Yandex DNS
    expect(countryOfIp('::ffff:77.88.8.8')).toBe('RU');
    expect(countryOfIp('2a02:6b8::1')).toBe('RU'); // Yandex IPv6
    expect(countryOfIp('salom')).toBeNull();
  });

  it('xususiy manzillar', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '192.168.1.5',
      '172.20.0.1',
      '::1',
      '::ffff:127.0.0.1',
      'fd00::1',
    ]) {
      expect(isPrivateIp(ip), ip).toBe(true);
    }
    expect(isPrivateIp('84.54.64.1')).toBe(false);
    expect(isPrivateIp('2a02:6b8::1')).toBe(false);
  });

  it('O‘zbekiston hududi', () => {
    expect(inUzbekistan(41.311, 69.279)).toBe(true); // Toshkent
    expect(inUzbekistan(39.654, 66.975)).toBe(true); // Samarqand
    expect(inUzbekistan(42.46, 59.6)).toBe(true); // Nukus
    expect(inUzbekistan(40.38, 71.78)).toBe(true); // Farg'ona
    expect(inUzbekistan(40.28, 69.62)).toBe(false); // Xo'jand (Tojikiston)
    expect(inUzbekistan(38.56, 68.78)).toBe(false); // Dushanbe
    expect(inUzbekistan(43.24, 76.89)).toBe(false); // Olmaota
    expect(inUzbekistan(40.53, 72.8)).toBe(false); // O'sh (Qirg'iziston)
    expect(inUzbekistan(55.75, 37.62)).toBe(false); // Moskva
  });
});
