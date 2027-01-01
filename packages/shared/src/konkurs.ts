import { z } from 'zod';
import { Role } from './roles';

/**
 * B118: BARFF konkurs (Grand Giveaway) — admin ilovasida faqat ko'rish.
 * Ma'lumot konkurs serveridan SMY Control orqali keladi (SMY'da "Admin ilovasiga chiqarish" yoqilsa).
 */
export const KONKURS_VIEW_ROLES = [Role.ADMIN, Role.OWNER, Role.MANAGER] as const;

export const konkursStatusSchema = z.object({
  contest: z.enum(['open', 'before', 'after', 'paused']),
  title: z.string(),
  counts: z.looseObject({
    registered: z.number(),
    active: z.number(),
    suspicious: z.number(),
    cancelled: z.number(),
    last24h: z.number(),
  }),
  days: z.array(z.object({ date: z.string(), count: z.number() })),
});
export type KonkursStatus = z.infer<typeof konkursStatusSchema>;

export const konkursParticipantSchema = z.object({
  id: z.number(),
  code: z.string(),
  seq: z.number(),
  status: z.enum(['active', 'suspicious', 'cancelled']),
  createdAt: z.string(),
  username: z.string().nullable(),
  name: z.string(),
  phone: z.string(),
  photoId: z.number().nullable(),
  ai: z
    .object({ verdict: z.string(), confidence: z.number().nullable(), reason: z.string() })
    .nullable()
    .optional(),
});
export type KonkursParticipant = z.infer<typeof konkursParticipantSchema>;

export const konkursListSchema = z.object({
  total: z.number(),
  page: z.number(),
  size: z.number(),
  items: z.array(konkursParticipantSchema),
});
export type KonkursList = z.infer<typeof konkursListSchema>;

/** B119: konkurs sovg'alari (rasm bilan; bot mijozlarga ko'rsatadi). */
export const KONKURS_EDIT_ROLES = [Role.ADMIN, Role.OWNER] as const;
export const konkursPrizeSchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string().nullable(),
  sort: z.number(),
  updatedAt: z.string(),
});
export type KonkursPrize = z.infer<typeof konkursPrizeSchema>;
export const konkursPrizesSchema = z.object({
  items: z.array(konkursPrizeSchema),
  max: z.number(),
});
export type KonkursPrizes = z.infer<typeof konkursPrizesSchema>;
/** Rasm — brauzerda JPEG'ga siqilgan base64 (≤ 2 MB). */
export const konkursPrizeInputSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).nullable().default(null),
  imageBase64: z
    .string()
    .max(2_800_000)
    .regex(/^[A-Za-z0-9+/]+=*$/)
    .optional(),
});
export type KonkursPrizeInput = z.infer<typeof konkursPrizeInputSchema>;

export const konkursListQuerySchema = z.object({
  q: z.string().trim().max(60).default(''),
  status: z.enum(['', 'active', 'suspicious', 'cancelled']).default(''),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type KonkursListQuery = z.infer<typeof konkursListQuerySchema>;

/** B121: ishtirokchi holatini o'zgartirish (tasdiqlash / shubhali / rad etish). */
export const konkursModerateSchema = z.object({
  status: z.enum(['active', 'suspicious', 'cancelled']),
  note: z.string().trim().max(250).default(''),
  notify: z.boolean().default(false),
});
export type KonkursModerate = z.infer<typeof konkursModerateSchema>;

/** B121: botda e'lon. */
export const KONKURS_AUDIENCES = ['participants', 'registered', 'all'] as const;
export const konkursBroadcastInputSchema = z.object({
  audience: z.enum(KONKURS_AUDIENCES),
  text: z.string().trim().min(2).max(4000),
});
export type KonkursBroadcastInput = z.infer<typeof konkursBroadcastInputSchema>;
export const konkursBroadcastSchema = z.object({
  id: z.number(),
  actor: z.string().nullable(),
  audience: z.string(),
  text: z.string(),
  status: z.string(),
  total: z.number(),
  sent: z.number(),
  failed: z.number(),
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
});
export type KonkursBroadcast = z.infer<typeof konkursBroadcastSchema>;
export const konkursBroadcastsSchema = z.object({ items: z.array(konkursBroadcastSchema) });

/**
 * B121: admin boshqaradigan sozlamalar (nom, sanalar, matnlar).
 * B123: konkursni to'xtatish admin ilovasidan olib tashlandi (faqat SMY Control'da).
 * Bot tokeni, AI kaliti, saqlash kanali — faqat SMY Control'da.
 */
export const konkursAdminSettingsSchema = z.object({
  contestTitle: z.string().trim().min(2).max(80),
  contestStart: z.iso.datetime().nullable(),
  contestEnd: z.iso.datetime().nullable(),
  welcomeText: z.string().trim().min(2).max(1500),
  rulesText: z.string().trim().min(2).max(3500),
  helpText: z.string().trim().min(2).max(1500),
  successText: z.string().trim().min(2).max(1000),
  closedText: z.string().trim().min(2).max(1000),
  notBarffText: z.string().trim().min(2).max(500),
});
export type KonkursAdminSettings = z.infer<typeof konkursAdminSettingsSchema>;
export const konkursAdminSettingsPatchSchema = konkursAdminSettingsSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, { error: 'Bo‘sh' });
export const konkursSettingsViewSchema = z.object({
  settings: konkursAdminSettingsSchema,
  bot: z.object({ connected: z.boolean(), username: z.string().nullable() }),
});
export type KonkursSettingsView = z.infer<typeof konkursSettingsViewSchema>;
/** Admin sozlamalari kalitlari (javobdan faqat shular olinadi). */
export const KONKURS_ADMIN_SETTINGS_KEYS_SAFE = Object.keys(
  konkursAdminSettingsSchema.shape,
) as (keyof KonkursAdminSettings)[];
