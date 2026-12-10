import { z } from 'zod';

/**
 * Zaxira geokoder — OpenStreetMap Nominatim (kalitsiz). Yandex kaliti yo'q, limit tugagan
 * yoki Yandex xato bergan bo'lsa ishlatiladi (#132). Javob Yandex ko'rinishiga o'giriladi,
 * shunda kesh va `formatUzAddress` (ruscha nomlar → o'zbekcha) o'zgarishsiz ishlaydi.
 *
 * Foydalanish qoidasi (operations.osmfoundation.org/policies/nominatim): ilova nomi bilan
 * User-Agent, sekundiga ≤ 1 so'rov, natijalar keshlanadi (geo_cache, 90 kun).
 */

export const DEFAULT_NOMINATIM_URL = 'https://nominatim.openstreetmap.org';
const MIN_GAP_MS = 1100;

const addressSchema = z.record(z.string(), z.string());
const placeSchema = z.object({
  lat: z.string(),
  lon: z.string(),
  name: z.string().optional(),
  display_name: z.string().optional(),
  address: addressSchema.optional(),
});

interface YandexLikeComponent {
  kind: string;
  name: string;
}

/** Nominatim `address` → Yandex `Components` (yuqoridan pastga). */
export function nominatimComponents(a: Record<string, string>): YandexLikeComponent[] {
  const out: YandexLikeComponent[] = [];
  const push = (kind: string, ...keys: string[]) => {
    for (const k of keys) {
      const v = a[k];
      if (v) {
        out.push({ kind, name: v });
        return;
      }
    }
  };
  push('province', 'state', 'region');
  push('area', 'county', 'state_district');
  push('locality', 'city', 'town', 'village', 'hamlet');
  push('district', 'city_district');
  push('district', 'suburb', 'quarter', 'neighbourhood', 'residential');
  push('street', 'road', 'pedestrian', 'footway');
  push('house', 'house_number');
  // Bir xil nomlarni (masalan, shahar = viloyat markazi) takrorlamaslik.
  return out.filter((c, i) => out.findIndex((d) => d.kind === c.kind && d.name === c.name) === i);
}

function precisionOf(c: YandexLikeComponent[]): string {
  if (c.some((x) => x.kind === 'house')) return 'exact';
  if (c.some((x) => x.kind === 'street')) return 'street';
  return 'other';
}

/** Yandex `GeoObjectCollection` ko'rinishidagi JSON (keshga va parseYandex'ga). */
export function toYandexShape(json: unknown): unknown {
  const list = Array.isArray(json) ? json : [json];
  const featureMember = list.flatMap((item) => {
    const p = placeSchema.safeParse(item);
    if (!p.success) return [];
    const comps = nominatimComponents(p.data.address ?? {});
    if (comps.length === 0) return [];
    return [
      {
        GeoObject: {
          name: p.data.name ?? comps.at(-1)?.name ?? '',
          description: p.data.display_name ?? '',
          Point: { pos: `${p.data.lon} ${p.data.lat}` },
          metaDataProperty: {
            GeocoderMetaData: {
              precision: precisionOf(comps),
              text: p.data.display_name ?? '',
              Address: { Components: [{ kind: 'country', name: 'Узбекистан' }, ...comps] },
            },
          },
        },
      },
    ];
  });
  return { response: { GeoObjectCollection: { featureMember } } };
}

let queue: Promise<unknown> = Promise.resolve();
let last = 0;

/** So'rovlarni ketma-ket, orasida ≥ 1,1 s bilan yuboradi (bitta jarayon ichida). */
function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = last + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    return fn();
  });
  queue = run.catch(() => undefined);
  return run;
}

export interface NominatimOptions {
  baseUrl: string;
  userAgent: string;
  fetch: typeof fetch;
  timeoutMs: number;
}

export async function nominatimRequest(
  opts: NominatimOptions,
  query:
    | { reverse: true; lat: number; lng: number }
    | { reverse: false; q: string; near?: { lat: number; lng: number } },
): Promise<unknown> {
  const url = new URL(query.reverse ? '/reverse' : '/search', opts.baseUrl);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('accept-language', 'ru');
  if (query.reverse) {
    url.searchParams.set('lat', query.lat.toFixed(6));
    url.searchParams.set('lon', query.lng.toFixed(6));
    url.searchParams.set('zoom', '18');
  } else {
    url.searchParams.set('q', query.q);
    url.searchParams.set('countrycodes', 'uz');
    url.searchParams.set('limit', '5');
    if (query.near) {
      const { lat, lng } = query.near;
      url.searchParams.set(
        'viewbox',
        [lng - 0.3, lat + 0.3, lng + 0.3, lat - 0.3].map((v) => v.toFixed(4)).join(','),
      );
    }
  }
  return throttled(async () => {
    const res = await opts.fetch(url, {
      signal: AbortSignal.timeout(opts.timeoutMs),
      headers: { accept: 'application/json', 'user-agent': opts.userAgent },
    });
    if (!res.ok) throw new Error(`nominatim ${String(res.status)}`);
    const json: unknown = await res.json();
    return json;
  });
}
