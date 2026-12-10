import {
  GEO_PRECISIONS,
  formatUzAddress,
  geoComponentSchema,
  tashkentDate,
  type GeoComponent,
  type GeoPrecision,
  type GeoReverseResponse,
  type GeoSuggestItem,
  type GeoSuggestResponse,
  type GeoUsage,
} from '@barff/shared';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../db/client';
import * as s from '../../db/schema';
import { nominatimRequest, toYandexShape } from './nominatim';

/**
 * Yandex Geocoder proksi (docs/13 §7, §7.1): kalit faqat serverda, `lang=ru_RU` javobi
 * o'zbekcha formatga o'giriladi. Bepul kalit limitida ishlash:
 *   - `geo_cache` (90 kun) — bir joy ikki marta so'ralmaydi;
 *   - `geo_usage` kunlik hisoblagich — 80% da adminga ogohlantirish, 100% da `available: false`
 *     (AddressPicker qo'lda rejimga o'tadi).
 */

export const GEO_CACHE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
export const GEO_WARN_RATIO = 0.8;
export const DEFAULT_GEOCODER_URL = 'https://geocode-maps.yandex.ru/1.x/';

export interface GeoServiceOptions {
  apiKey: string | undefined;
  dailyLimit: number;
  baseUrl?: string;
  fetch?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
  /**
   * Zaxira geokoder (OSM Nominatim) — Yandex kaliti yo'q / limit / xato bo'lsa (#132).
   * `null` — o'chiq (testlar).
   */
  fallback?: { baseUrl: string; userAgent: string } | null;
}

/* ------------------------------------------------------------------ Yandex javobi */

const geoObjectSchema = z.object({
  GeoObject: z.object({
    name: z.string().optional(),
    description: z.string().optional(),
    Point: z.object({ pos: z.string() }),
    metaDataProperty: z.object({
      GeocoderMetaData: z.object({
        precision: z.string().optional(),
        text: z.string().optional(),
        Address: z.object({ Components: z.array(geoComponentSchema).optional() }).optional(),
      }),
    }),
  }),
});

const yandexResponseSchema = z.object({
  response: z.object({
    GeoObjectCollection: z.object({ featureMember: z.array(geoObjectSchema) }),
  }),
});

interface ParsedGeoObject {
  lat: number;
  lng: number;
  precision: GeoPrecision;
  components: GeoComponent[];
  name: string;
  description: string;
}

function toPrecision(v: string | undefined): GeoPrecision {
  return (GEO_PRECISIONS as readonly string[]).includes(v ?? '') ? (v as GeoPrecision) : 'other';
}

function parseYandex(json: unknown): ParsedGeoObject[] | null {
  const parsed = yandexResponseSchema.safeParse(json);
  if (!parsed.success) return null;
  return parsed.data.response.GeoObjectCollection.featureMember.flatMap((m) => {
    const g = m.GeoObject;
    const [lngS, latS] = g.Point.pos.split(' ');
    const lat = Number(latS);
    const lng = Number(lngS);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    const meta = g.metaDataProperty.GeocoderMetaData;
    return [
      {
        lat,
        lng,
        precision: toPrecision(meta.precision),
        components: (meta.Address?.Components ?? []).filter((c) => c.kind !== 'country'),
        name: g.name ?? '',
        description: g.description ?? '',
      },
    ];
  });
}

/* ------------------------------------------------------------------ kesh kalitlari */

/** ~10 m aniqlik: 4 kasr xona (kenglik bo'yicha ≈ 11 m). */
export function reverseCacheKey(lat: number, lng: number): string {
  return `r:${lat.toFixed(4)},${lng.toFixed(4)}`;
}

export function suggestCacheKey(q: string, lat?: number, lng?: number): string {
  const near = lat !== undefined && lng !== undefined ? `@${lat.toFixed(2)},${lng.toFixed(2)}` : '';
  return `s:${q.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 150)}${near}`;
}

function dayKey(now: Date): string {
  const d = tashkentDate(now);
  return `${String(d.y)}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
}

type Unavailable = 'limit' | 'unconfigured' | 'error';

/* ------------------------------------------------------------------ xizmat */

export class GeoService {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;
  private readonly baseUrl: string;

  constructor(
    private readonly db: Db,
    private readonly opts: GeoServiceOptions,
  ) {
    this.fetchImpl = opts.fetch ?? fetch;
    this.now = opts.now ?? (() => new Date());
    this.baseUrl = opts.baseUrl ?? DEFAULT_GEOCODER_URL;
  }

  async usage(): Promise<GeoUsage> {
    const day = dayKey(this.now());
    const [row] = await this.db
      .select({ count: s.geoUsage.count })
      .from(s.geoUsage)
      .where(eq(s.geoUsage.day, day))
      .limit(1);
    const used = row?.count ?? 0;
    const limit = this.opts.dailyLimit;
    return { day, used, limit, ratio: limit > 0 ? used / limit : 1 };
  }

  async reverse(lat: number, lng: number): Promise<GeoReverseResponse> {
    const key = reverseCacheKey(lat, lng);
    const cached = await this.cacheGet(key);
    const result = cached ?? (await this.request(`${lng.toFixed(6)},${lat.toFixed(6)}`, key, true));
    if (typeof result === 'string') {
      return { available: false, address: null, precision: null, components: [], reason: result };
    }
    const first = result[0];
    if (!first) {
      // Yandex hech narsa topmadi (cho'l, chegara) — qo'lda kiritiladi, lekin geokoder ishlaydi.
      return { available: true, address: null, precision: 'other', components: [], reason: null };
    }
    return {
      available: true,
      address: formatUzAddress(first.components),
      precision: first.precision,
      components: first.components,
      reason: null,
    };
  }

  async suggest(q: string, lat?: number, lng?: number): Promise<GeoSuggestResponse> {
    const key = suggestCacheKey(q, lat, lng);
    const cached = await this.cacheGet(key);
    const result =
      cached ??
      (await this.request(
        q,
        key,
        false,
        lat !== undefined && lng !== undefined ? { lat, lng } : undefined,
      ));
    if (typeof result === 'string') return { available: false, items: [], reason: result };
    const items: GeoSuggestItem[] = result.map((o) => {
      const f = formatUzAddress(o.components);
      const subtitle = [f.district, f.region].filter(Boolean).join(', ');
      return { title: f.text || o.name, subtitle, lat: o.lat, lng: o.lng, precision: o.precision };
    });
    return { available: true, items, reason: null };
  }

  /* -------------------------------------------------------------- ichki */

  private async cacheGet(key: string): Promise<ParsedGeoObject[] | null> {
    const [row] = await this.db
      .select({ response: s.geoCache.response, createdAt: s.geoCache.createdAt })
      .from(s.geoCache)
      .where(eq(s.geoCache.cacheKey, key))
      .limit(1);
    if (!row || this.now().getTime() - row.createdAt.getTime() > GEO_CACHE_TTL_MS) return null;
    return parseYandex(row.response);
  }

  private async cacheSet(key: string, response: unknown): Promise<void> {
    await this.db
      .insert(s.geoCache)
      .values({ cacheKey: key, response, createdAt: this.now() })
      .onDuplicateKeyUpdate({ set: { response, createdAt: this.now() } });
  }

  /** Limit ichida bo'lsa hisoblagichni oshiradi; oshib ketgan bo'lsa false. */
  private async takeQuota(): Promise<boolean> {
    const limit = this.opts.dailyLimit;
    if (limit <= 0) return false;
    const day = dayKey(this.now());
    await this.db
      .insert(s.geoUsage)
      .values({ day, count: 0 })
      .onDuplicateKeyUpdate({ set: { day } });
    // Atomik: faqat limitdan kichik bo'lsa oshadi.
    const [res] = await this.db
      .update(s.geoUsage)
      .set({ count: sql`${s.geoUsage.count} + 1` })
      .where(and(eq(s.geoUsage.day, day), sql`${s.geoUsage.count} < ${limit}`));
    if (res.affectedRows === 0) return false;
    await this.maybeWarn(day, limit);
    return true;
  }

  /** 80% — ADMIN/MANAGER ga bir marta bildirishnoma (docs/13 §7.1.5). */
  private async maybeWarn(day: string, limit: number): Promise<void> {
    const [res] = await this.db
      .update(s.geoUsage)
      .set({ warnedAt: this.now() })
      .where(
        and(
          eq(s.geoUsage.day, day),
          isNull(s.geoUsage.warnedAt),
          sql`${s.geoUsage.count} >= ${Math.ceil(limit * GEO_WARN_RATIO)}`,
        ),
      );
    if (res.affectedRows === 0) return;
    const admins = await this.db
      .select({ id: s.users.id })
      .from(s.users)
      .where(and(inArray(s.users.role, ['ADMIN', 'MANAGER']), eq(s.users.isActive, true)));
    if (admins.length === 0) return;
    await this.db.insert(s.notifications).values(
      admins.map((u) => ({
        userId: u.id,
        type: 'GEO_LIMIT_WARNING',
        title: 'Xarita manzil limiti 80% ga yetdi',
        body: `Bugun ${String(Math.ceil(limit * GEO_WARN_RATIO))}/${String(limit)} so'rov. Limit tugasa, manzil qo'lda kiritiladi.`,
      })),
    );
  }

  private async request(
    geocode: string,
    cacheKey: string,
    reverse: boolean,
    near?: { lat: number; lng: number },
  ): Promise<ParsedGeoObject[] | Unavailable> {
    const primary = await this.requestYandex(geocode, cacheKey, reverse, near);
    if (typeof primary !== 'string' || !this.opts.fallback) return primary;
    const backup = await this.requestFallback(geocode, cacheKey, reverse, near);
    return backup ?? primary;
  }

  /** OSM Nominatim: natija Yandex ko'rinishida keshlanadi. Xato bo'lsa — null. */
  private async requestFallback(
    geocode: string,
    cacheKey: string,
    reverse: boolean,
    near?: { lat: number; lng: number },
  ): Promise<ParsedGeoObject[] | null> {
    const fb = this.opts.fallback;
    if (!fb) return null;
    const opts = {
      ...fb,
      fetch: this.fetchImpl,
      timeoutMs: this.opts.timeoutMs ?? 5000,
    };
    try {
      let raw: unknown;
      if (reverse) {
        const [lngS, latS] = geocode.split(',');
        raw = await nominatimRequest(opts, {
          reverse: true,
          lat: Number(latS),
          lng: Number(lngS),
        });
      } else {
        raw = await nominatimRequest(opts, {
          reverse: false,
          q: geocode,
          ...(near ? { near } : {}),
        });
      }
      const json = toYandexShape(raw);
      const parsed = parseYandex(json);
      if (!parsed) return null;
      await this.cacheSet(cacheKey, json);
      return parsed;
    } catch {
      return null;
    }
  }

  private async requestYandex(
    geocode: string,
    cacheKey: string,
    reverse: boolean,
    near?: { lat: number; lng: number },
  ): Promise<ParsedGeoObject[] | Unavailable> {
    if (!this.opts.apiKey) return 'unconfigured';
    if (!(await this.takeQuota())) return 'limit';
    const url = new URL(this.baseUrl);
    url.searchParams.set('apikey', this.opts.apiKey);
    url.searchParams.set('geocode', geocode);
    url.searchParams.set('format', 'json');
    url.searchParams.set('lang', 'ru_RU');
    url.searchParams.set('results', reverse ? '1' : '5');
    if (reverse) url.searchParams.set('kind', 'house');
    if (near) {
      url.searchParams.set('ll', `${near.lng.toFixed(5)},${near.lat.toFixed(5)}`);
      url.searchParams.set('spn', '0.6,0.6');
    }
    let json: unknown;
    try {
      const res = await this.fetchImpl(url, {
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 5000),
        headers: { accept: 'application/json' },
      });
      if (!res.ok) return 'error';
      json = await res.json();
    } catch {
      return 'error';
    }
    const parsed = parseYandex(json);
    if (!parsed) return 'error';
    await this.cacheSet(cacheKey, json);
    return parsed;
  }
}
