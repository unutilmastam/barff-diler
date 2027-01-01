/**
 * B109: SMY Control ulagichi. BARFF har ~5 daqiqada SMY'ga (o'z hostingida, masalan
 * https://smy.itcode.uz) imzolangan hisobot yuboradi va javobda SMY imzolagan litsenziya
 * (Ed25519) hamda sozlamalarni oladi. Litsenziya mahalliy obuna qatoriga qo'llanadi —
 * mavjud 402 himoyasi o'zgarishsiz. SMY ishlamasa — oxirgi qo'llangan holat bilan ishlaydi.
 * Birinchi ulanishda eski obuna/to'lov/sozlamalar SMY'ga ko'chiriladi (`import`).
 */
import { APP_ABOUT_SETTINGS_KEY, API_PREFIX, appAboutSchema } from '@barff/shared';
import {
  CONNECT_HEADERS,
  CONNECT_PATH,
  KONKURS_CONNECT_PATH,
  LICENSE_TOKEN_PREFIX,
  PROJECT_SLUG_RE,
  licensePayloadSchema,
  projectImportSchema,
  syncRequestSchema,
  syncResponseSchema,
  type LicensePayload,
  type ProjectConfig,
  type ProjectImport,
} from '@barff/shared/connect';
import { eq } from 'drizzle-orm';
import { createHmac, createPublicKey, verify, type KeyObject } from 'node:crypto';
import { z } from 'zod';
import { APP_VERSION, type Env } from '../../config';
import type { Database } from '../../db/client';
import * as s from '../../db/schema';
import { IP_DATA_DATE } from '../../lib/geo/ip-data';
import { readAbout } from '../license/about';
import type { RegionService } from '../license/region';
import type { LicenseService } from '../license/service';
import { vendorSystem, type SystemOptions } from '../license/system';
import { vendorHealth, vendorUsage } from '../license/usage';
import { RESET_KEY_KEY, SETUP_CONTROLS_KEY, setupControls } from '../setup/controls';

export const SMY_STATE_KEY = 'smy.state';
/** Sinxronlash oralig'i (cron har daqiqa chaqiradi). B117: 1 daqiqa — SMY Control'dagi o'zgarish tez yetib kelsin. */
export const SMY_SYNC_INTERVAL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 20_000;

export interface SmyConfig {
  url: string;
  project: string;
  publicKey: KeyObject;
  publicKeyRaw: string;
  connectKey: string;
}

/** `.env` dagi SMY_* → sozlama. Hech biri yo'q — null; chala/noto'g'ri — sabab bilan null. */
export function smyConfig(env: Env): { config: SmyConfig | null; problem: string | null } {
  const { SMY_URL, SMY_PROJECT, SMY_PUBLIC_KEY, SMY_CONNECT_KEY } = env;
  const given = [SMY_URL, SMY_PROJECT, SMY_PUBLIC_KEY, SMY_CONNECT_KEY].filter(Boolean).length;
  if (given === 0) return { config: null, problem: null };
  if (given < 4) {
    return {
      config: null,
      problem: 'SMY_URL, SMY_PROJECT, SMY_PUBLIC_KEY, SMY_CONNECT_KEY — to‘rttasi kerak',
    };
  }
  const url = z.url().safeParse(SMY_URL);
  if (!url.success || !/^https?:\/\//.test(url.data))
    return { config: null, problem: 'SMY_URL noto‘g‘ri' };
  if (env.NODE_ENV === 'production' && !url.data.startsWith('https://')) {
    return { config: null, problem: 'SMY_URL https:// bo‘lishi kerak' };
  }
  if (!PROJECT_SLUG_RE.test(SMY_PROJECT ?? ''))
    return { config: null, problem: 'SMY_PROJECT noto‘g‘ri' };
  if (!/^[\w-]{43}$/.test(SMY_PUBLIC_KEY ?? ''))
    return { config: null, problem: 'SMY_PUBLIC_KEY noto‘g‘ri' };
  if ((SMY_CONNECT_KEY ?? '').length < 32)
    return { config: null, problem: 'SMY_CONNECT_KEY noto‘g‘ri' };
  let publicKey: KeyObject;
  try {
    publicKey = createPublicKey({
      key: { kty: 'OKP', crv: 'Ed25519', x: SMY_PUBLIC_KEY ?? '' },
      format: 'jwk',
    });
  } catch {
    return { config: null, problem: 'SMY_PUBLIC_KEY noto‘g‘ri' };
  }
  return {
    config: {
      url: url.data.replace(/\/+$/, ''),
      project: SMY_PROJECT ?? '',
      publicKey,
      publicKeyRaw: SMY_PUBLIC_KEY ?? '',
      connectKey: SMY_CONNECT_KEY ?? '',
    },
    problem: null,
  };
}

/** `smy1.<payload>.<imzo>` — imzo to'g'ri bo'lsa ichidagi ma'lumot, aks holda null. */
export function verifySmyLicense(token: string, key: KeyObject): LicensePayload | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== LICENSE_TOKEN_PREFIX) return null;
  const [, body = '', sig = ''] = parts;
  let ok: boolean;
  try {
    ok = verify(
      null,
      Buffer.from(`${LICENSE_TOKEN_PREFIX}.${body}`),
      key,
      Buffer.from(sig, 'base64url'),
    );
  } catch {
    return null;
  }
  if (!ok) return null;
  try {
    const parsed = licensePayloadSchema.safeParse(
      JSON.parse(Buffer.from(body, 'base64url').toString('utf8')),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const stateSchema = z.object({
  imported: z.boolean().default(false),
  configVersion: z.number().int().nonnegative().default(0),
  /**
   * B120: sozlamalar qaysi ilova versiyasida qo'llangan. Yangi versiya yangi maydonni (masalan
   * `konkurs`) taniydi — eski versiya uni tashlab yuborgan bo'lishi mumkin, shuning uchun qayta qo'llanadi.
   */
  configAppliedBy: z.string().nullable().default(null),
  licenseIat: z.number().int().nonnegative().default(0),
  lastSyncAt: z.string().nullable().default(null),
  lastError: z.string().nullable().default(null),
});
export type SmyState = z.infer<typeof stateSchema>;

const resetKeySchema = z.object({ hash: z.string().length(64), createdAt: z.string() });

export type SyncOutcome =
  | { ok: true; licenseChanged: boolean; configApplied: boolean; imported: boolean }
  | { ok: false; error: string };

export interface SmyConnectorDeps {
  database: Database;
  license: LicenseService;
  region: RegionService | null;
  system: SystemOptions;
  fetch?: typeof fetch;
  now?: () => Date;
  log?: (msg: string, meta?: Record<string, unknown>) => void;
}

export class SmyConnector {
  private running: Promise<SyncOutcome> | null = null;
  private lastAttempt = 0;
  private lastTime = 0;

  constructor(
    readonly config: SmyConfig,
    private readonly deps: SmyConnectorDeps,
  ) {}

  private get db() {
    return this.deps.database.db;
  }

  private now() {
    return this.deps.now?.() ?? new Date();
  }

  private log(msg: string, meta?: Record<string, unknown>) {
    this.deps.log?.(msg, meta);
  }

  async state(): Promise<SmyState> {
    const [row] = await this.db
      .select({ value: s.settings.value })
      .from(s.settings)
      .where(eq(s.settings.key, SMY_STATE_KEY))
      .limit(1);
    const p = stateSchema.safeParse(row?.value ?? {});
    return p.success ? p.data : stateSchema.parse({});
  }

  private async saveState(patch: Partial<SmyState>) {
    const value = { ...(await this.state()), ...patch };
    await this.db
      .insert(s.settings)
      .values({ key: SMY_STATE_KEY, value })
      .onDuplicateKeyUpdate({ set: { value } });
  }

  /** Cron/taymer uchun: oxirgi urinishdan beri oraliq o'tgan bo'lsa — sinxronlash. */
  async maybeSync(): Promise<SyncOutcome | null> {
    if (this.running) return null;
    if (Date.now() - this.lastAttempt < SMY_SYNC_INTERVAL_MS - 15_000) return null;
    return this.sync();
  }

  /** Bir vaqtda bitta so'rov (parallel chaqiruv — o'sha natijani kutadi). */
  sync(): Promise<SyncOutcome> {
    this.running ??= this.syncOnce().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async syncOnce(): Promise<SyncOutcome> {
    this.lastAttempt = Date.now();
    try {
      return await this.exchange();
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.log('SMY: sinxronlash xatosi', { error });
      await this.saveState({ lastError: error.slice(0, 300) }).catch(() => undefined);
      return { ok: false, error };
    }
  }

  private async exchange(): Promise<SyncOutcome> {
    const state = await this.state();
    const body = await this.buildRequest(state);
    const raw = JSON.stringify(body);
    // Imzo vaqti har so'rovda oshib boradi (SMY takroriy so'rovni rad etadi).
    const time = Math.max(Date.now(), this.lastTime + 1);
    this.lastTime = time;
    const signature = createHmac('sha256', this.config.connectKey)
      .update(`${String(time)}.${raw}`)
      .digest('hex');
    const doFetch = this.deps.fetch ?? fetch;
    const res = await doFetch(`${this.config.url}${API_PREFIX}${CONNECT_PATH}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [CONNECT_HEADERS.project]: this.config.project,
        [CONNECT_HEADERS.time]: String(time),
        [CONNECT_HEADERS.signature]: signature,
      },
      body: raw,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      const text = (await res.text().catch(() => '')).slice(0, 200);
      throw new Error(`SMY javobi ${String(res.status)}: ${text}`);
    }
    const parsed = syncResponseSchema.safeParse(await res.json());
    if (!parsed.success) throw new Error('SMY javobi noto‘g‘ri formatda');
    const reply = parsed.data;

    const lic = verifySmyLicense(reply.license, this.config.publicKey);
    if (!lic) throw new Error('SMY litsenziya imzosi noto‘g‘ri (SMY_PUBLIC_KEY tekshiring)');
    if (lic.pid !== this.config.project) throw new Error('Litsenziya boshqa loyiha uchun');
    if (lic.iat < state.licenseIat) throw new Error('Litsenziya eskirgan (oldingisidan eski)');

    const licenseChanged = await this.deps.license.applyRemote({
      installId: lic.iid,
      plan: lic.plan,
      monthlyFee: lic.monthlyFee,
      paidUntil: new Date(lic.paidUntil),
      graceDays: lic.graceDays,
      manualLock: lic.manualLock,
      lockReason: lic.lockReason,
    });
    await this.deps.license.mirrorPayments(reply.payments);
    const configApplied =
      reply.config.version !== state.configVersion || state.configAppliedBy !== APP_VERSION;
    if (configApplied) await this.applyConfig(reply.config);
    await this.saveState({
      imported: reply.imported,
      configVersion: reply.config.version,
      configAppliedBy: APP_VERSION,
      licenseIat: lic.iat,
      lastSyncAt: this.now().toISOString(),
      lastError: null,
    });
    return { ok: true, licenseChanged, configApplied, imported: reply.imported };
  }

  /**
   * B118: konkurs serveriga (SMY orqali) so'rov. O'qish — GET; B119: sovg'alar — POST/PUT/DELETE.
   * SMY bu loyiha uchun ruxsat bermagan bo'lsa — 403. Javob — konkurs serverining javobi.
   */
  async konkurs(
    path: string,
    actor: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
    body?: Record<string, unknown>,
  ): Promise<Response> {
    const raw = JSON.stringify({
      ...(method === 'GET' ? {} : { method }),
      path,
      actor: actor.slice(0, 40) || 'Admin',
      ...(body ? { body } : {}),
    });
    const time = String(Date.now());
    const signature = createHmac('sha256', this.config.connectKey)
      .update(`${time}.${raw}`)
      .digest('hex');
    const doFetch = this.deps.fetch ?? fetch;
    return doFetch(`${this.config.url}${API_PREFIX}${KONKURS_CONNECT_PATH}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [CONNECT_HEADERS.project]: this.config.project,
        [CONNECT_HEADERS.time]: time,
        [CONNECT_HEADERS.signature]: signature,
      },
      body: raw,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  }

  private async buildRequest(state: SmyState) {
    const now = this.now();
    const { database, region, system } = this.deps;
    // Har bir qism alohida: biri xato bersa ham qolgani yuboriladi.
    const part = async <T>(fn: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await fn();
      } catch (err) {
        this.log('SMY: hisobot qismi olinmadi', { err: String(err) });
        return undefined;
      }
    };
    const shape = syncRequestSchema.shape;
    const pick = <T>(schema: z.ZodType<T>, v: unknown): T | undefined => {
      const p = schema.safeParse(v);
      return p.success ? p.data : undefined;
    };
    const [health, usage, sys] = await Promise.all([
      part(() => vendorHealth(database)),
      part(() => vendorUsage(database.db, now)),
      part(() => vendorSystem(database, system)),
    ]);
    const body: Record<string, unknown> = {
      appVersion: APP_VERSION.slice(0, 60) || 'dev',
      configVersion: state.configVersion,
      health: pick(shape.health, health),
      usage: pick(shape.usage, usage),
      system: pick(shape.system, sys),
      region: region
        ? pick(shape.region, { dataDate: IP_DATA_DATE, blocked: region.blockedLog().slice(0, 50) })
        : undefined,
    };
    if (!state.imported) {
      const data = await part(() => this.buildImport());
      if (data) body.import = data;
    }
    return body;
  }

  /** Birinchi ulanish: shu tizimdagi obuna, to'lovlar va SMY sozlamalari. */
  async buildImport(): Promise<ProjectImport | undefined> {
    const db = this.db;
    const exp = await this.deps.license.exportForSmy();
    if (!exp.row) return undefined;
    const [about, controls, keyRow, region] = await Promise.all([
      readAbout(db),
      setupControls(db),
      db
        .select({ value: s.settings.value })
        .from(s.settings)
        .where(eq(s.settings.key, RESET_KEY_KEY))
        .limit(1),
      this.deps.region?.settings(),
    ]);
    const key = resetKeySchema.safeParse(keyRow[0]?.value);
    const candidate = {
      installId: exp.row.installId,
      clientName: exp.row.clientName,
      plan: exp.row.plan,
      monthlyFee: exp.row.monthlyFee,
      paidUntil: exp.row.paidUntil.toISOString(),
      graceDays: exp.row.graceDays,
      manualLock: exp.row.manualLock,
      lockReason: exp.row.lockReason,
      navHidden: exp.navHidden,
      region,
      about,
      setupControls: controls,
      resetKey: key.success ? key.data : null,
      payments: exp.payments,
    };
    const parsed = projectImportSchema.safeParse(candidate);
    if (!parsed.success) {
      this.log('SMY: ko‘chirish ma’lumoti noto‘g‘ri', { issues: parsed.error.issues.slice(0, 5) });
      return undefined;
    }
    return parsed.data;
  }

  /** SMY sozlamalari → shu tizim (`settings`). */
  private async applyConfig(config: ProjectConfig) {
    const db = this.db;
    await this.deps.license.applyNavHidden(config.navHidden);
    await this.deps.license.applyDesignPolicy(config.designs);
    await this.deps.region?.apply(config.region);
    const about = appAboutSchema.parse(config.about);
    const writes: { key: string; value: unknown }[] = [
      { key: APP_ABOUT_SETTINGS_KEY, value: about },
      { key: SETUP_CONTROLS_KEY, value: config.setupControls },
    ];
    if (config.resetKeyHash) {
      writes.push({
        key: RESET_KEY_KEY,
        value: {
          hash: config.resetKeyHash,
          createdAt: config.resetKeyCreatedAt ?? this.now().toISOString(),
        },
      });
    }
    await db.transaction(async (tx) => {
      for (const w of writes) {
        await tx
          .insert(s.settings)
          .values(w)
          .onDuplicateKeyUpdate({ set: { value: w.value } });
      }
      if (!config.resetKeyHash)
        await tx.delete(s.settings).where(eq(s.settings.key, RESET_KEY_KEY));
      await tx.insert(s.auditLogs).values({
        userId: null,
        action: 'smy.config',
        entity: 'settings',
        entityId: SMY_STATE_KEY,
        after: { version: config.version },
      });
    });
    this.log('SMY: sozlamalar yangilandi', { version: config.version });
  }
}
