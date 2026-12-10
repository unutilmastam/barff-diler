import { formatUzAddress, type GeoComponent } from '@barff/shared';
import { describe, expect, it } from 'vitest';
import { nominatimComponents, toYandexShape } from './nominatim';

/** Nominatim `/reverse?accept-language=ru` javobi namunasi (Toshkent). */
const TASHKENT = {
  lat: '41.3111',
  lon: '69.2797',
  name: '',
  display_name: '11, улица Амира Темура, Юнусабадский район, Ташкент, Узбекистан',
  address: {
    house_number: '11',
    road: 'улица Амира Темура',
    city_district: 'Юнусабадский район',
    city: 'Ташкент',
    country: 'Узбекистан',
    country_code: 'uz',
  },
};

const VILLAGE = {
  lat: '38.27',
  lon: '67.89',
  display_name: 'Денау, Денауский район, Сурхандарьинская область, Узбекистан',
  address: {
    town: 'Денау',
    county: 'Денауский район',
    state: 'Сурхандарьинская область',
    country: 'Узбекистан',
  },
};

describe('Nominatim → Yandex ko‘rinishi (#132)', () => {
  it('komponentlar tartibi va turlari', () => {
    expect(nominatimComponents(TASHKENT.address)).toEqual([
      { kind: 'locality', name: 'Ташкент' },
      { kind: 'district', name: 'Юнусабадский район' },
      { kind: 'street', name: 'улица Амира Темура' },
      { kind: 'house', name: '11' },
    ]);
  });

  it('Yandex sxemasiga mos: aniqlik, nuqta, o‘zbekcha manzil', () => {
    const shape = toYandexShape(TASHKENT) as {
      response: {
        GeoObjectCollection: {
          featureMember: {
            GeoObject: {
              Point: { pos: string };
              metaDataProperty: {
                GeocoderMetaData: { precision: string; Address: { Components: GeoComponent[] } };
              };
            };
          }[];
        };
      };
    };
    const g = shape.response.GeoObjectCollection.featureMember[0]?.GeoObject;
    expect(g?.Point.pos).toBe('69.2797 41.3111');
    expect(g?.metaDataProperty.GeocoderMetaData.precision).toBe('exact');
    const f = formatUzAddress(
      (g?.metaDataProperty.GeocoderMetaData.Address.Components ?? []).filter(
        (c) => c.kind !== 'country',
      ),
    );
    expect(f.text).toMatch(/Amir Temur/);
    expect(f.house).toBe('11-uy');
  });

  it('qishloq: viloyat va tuman, uy raqamisiz — "other"', () => {
    const shape = toYandexShape([VILLAGE]) as {
      response: { GeoObjectCollection: { featureMember: unknown[] } };
    };
    expect(shape.response.GeoObjectCollection.featureMember).toHaveLength(1);
    const comps = nominatimComponents(VILLAGE.address);
    const f = formatUzAddress(comps);
    expect(f.region).toMatch(/Surxondaryo/);
    expect(f.district).toMatch(/Denov/);
  });

  it('bo‘sh / noto‘g‘ri javob — natija yo‘q', () => {
    const shape = toYandexShape({ error: 'Unable to geocode' }) as {
      response: { GeoObjectCollection: { featureMember: unknown[] } };
    };
    expect(shape.response.GeoObjectCollection.featureMember).toHaveLength(0);
  });
});
