import {
  REGION_DEFAULTS,
  REGION_DOMAIN,
  regionSettingsSchema,
  type RegionSettings,
  type VendorRegion,
} from '@barff/shared';
import { eq } from 'drizzle-orm';
import type { DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { IP_DATA_DATE, countryOfIp, isPrivateIp, type GeoCountry } from '../../lib/geo';

/**
 * B95: davlat va domen cheklovi — faqat SMY Control (VENDOR) boshqaradi. `settings` jadvalida
 * (`vendor.region`). SMY ilovasi va VENDOR hisobi hech qachon bloklanmaydi.
 */
export const REGION_SETTINGS_KEY = 'vendor.region';
const CACHE_MS = 30_000;
const LOG_MAX = 50;
const LOG_REPEAT_MS = 5 * 60_000;

export type RegionBlock = 'COUNTRY' | 'DOMAIN';
export interface RegionDecision {
  blocked: RegionBlock | null;
  country: GeoCountry | null;
}

/** Ichki manzillar (server o'zi, test) — domen tekshirilmaydi. */
function localHost(host: string): boolean {
  return /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?|0\.0\.0\.0)$/i.test(host);
}

export function hostAllowed(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  return h === REGION_DOMAIN || h.endsWith(`.${REGION_DOMAIN}`) || localHost(h);
}

export function decide(settings: RegionSettings, ip: string, host: string): RegionDecision {
  const priv = isPrivateIp(ip);
  const country = priv ? null : countryOfIp(ip);
  if (settings.domainLock && host && !hostAllowed(host)) return { blocked: 'DOMAIN', country };
  if (settings.ipCheck && !priv && !settings.countries[country ?? 'OTHER']) {
    return { blocked: 'COUNTRY', country };
  }
  return { blocked: null, country };
}

export class RegionService {
  private cache: { at: number; value: RegionSettings } | null = null;
  private log: VendorRegion['blocked'] = [];
  private lastLogged = new Map<string, number>();

  constructor(
    private readonly db: DbExecutor,
    private readonly opts: { production: boolean; now?: () => number } = { production: false },
  ) {}

  private now() {
    return this.opts.now?.() ?? Date.now();
  }

  async settings(): Promise<RegionSettings> {
    if (this.cache && this.now() - this.cache.at < CACHE_MS) return this.cache.value;
    const [row] = await this.db
      .select({ value: s.settings.value })
      .from(s.settings)
      .where(eq(s.settings.key, REGION_SETTINGS_KEY))
      .limit(1);
    const parsed = regionSettingsSchema.safeParse(row?.value);
    const value = parsed.success ? parsed.data : REGION_DEFAULTS;
    this.cache = { at: this.now(), value };
    return value;
  }

  /** Domen qulfi faqat productionda (dev/test/e2e — localhost). */
  private effective(settings: RegionSettings): RegionSettings {
    return this.opts.production ? settings : { ...settings, domainLock: false };
  }

  async check(ip: string, host: string, path?: string): Promise<RegionDecision> {
    const d = decide(this.effective(await this.settings()), ip, host);
    if (d.blocked && path !== undefined) this.remember(ip, host, path, d);
    return d;
  }

  private remember(ip: string, host: string, path: string, d: RegionDecision) {
    const key = `${ip}|${d.blocked ?? ''}`;
    const last = this.lastLogged.get(key) ?? 0;
    if (this.now() - last < LOG_REPEAT_MS) return;
    this.lastLogged.set(key, this.now());
    if (this.lastLogged.size > 1000) this.lastLogged.clear();
    this.log = [
      {
        at: new Date(this.now()).toISOString(),
        ip: ip.slice(0, 64),
        country: d.country,
        host: host.slice(0, 120),
        reason: d.blocked ?? 'COUNTRY',
        path: path.split('?')[0]?.slice(0, 120) ?? '',
      },
      ...this.log,
    ].slice(0, LOG_MAX);
  }

  blockedLog(): VendorRegion['blocked'] {
    return this.log;
  }

  async save(value: RegionSettings, by: { userId: number; ip: string }): Promise<RegionSettings> {
    const before = await this.settings();
    await this.db
      .insert(s.settings)
      .values({ key: REGION_SETTINGS_KEY, value })
      .onDuplicateKeyUpdate({ set: { value } });
    await this.db.insert(s.auditLogs).values({
      userId: by.userId,
      action: 'vendor.region',
      entity: 'settings',
      entityId: REGION_SETTINGS_KEY,
      before,
      after: value,
      ip: by.ip.slice(0, 45),
    });
    this.cache = { at: this.now(), value };
    return value;
  }

  /** B109: SMY Control yuborgan sozlama (audit — tizim nomidan). */
  async apply(value: RegionSettings): Promise<void> {
    const before = await this.settings();
    if (JSON.stringify(before) === JSON.stringify(value)) return;
    await this.db
      .insert(s.settings)
      .values({ key: REGION_SETTINGS_KEY, value })
      .onDuplicateKeyUpdate({ set: { value } });
    await this.db.insert(s.auditLogs).values({
      userId: null,
      action: 'region.smy_sync',
      entity: 'settings',
      entityId: REGION_SETTINGS_KEY,
      before,
      after: value,
    });
    this.cache = { at: this.now(), value };
  }

  /** Shu sozlama bilan (domen qulfi productiondagidek) — xarita cheklovi frontend uchun. */
  async publicInfo(ip: string, host: string) {
    const settings = await this.settings();
    const d = decide(this.effective(settings), ip, host);
    return { blocked: d.blocked, country: d.country, mapUzOnly: settings.mapUzOnly };
  }

  vendorView(settings: RegionSettings, ip: string, host: string): VendorRegion {
    const country = isPrivateIp(ip) ? null : countryOfIp(ip);
    // SMY'ning o'zi bloklanmaydi — lekin boshqa ilovalarda shu qurilma bloklanarmidi?
    const d = decide(this.effective(settings), ip, host);
    return {
      settings,
      you: { ip, country, host },
      youWouldBeBlocked: d.blocked !== null,
      dataDate: IP_DATA_DATE,
      blocked: this.log,
    };
  }
}
