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

export const konkursDrawSchema = z.object({
  id: z.number(),
  title: z.string(),
  winnersCount: z.number(),
  poolSize: z.number(),
  createdAt: z.string(),
  winners: z.array(
    z.object({
      place: z.number(),
      code: z.string(),
      name: z.string(),
      phone: z.string(),
      username: z.string().nullable(),
    }),
  ),
});
export const konkursDrawsSchema = z.object({ items: z.array(konkursDrawSchema) });
export type KonkursDraw = z.infer<typeof konkursDrawSchema>;

export const konkursListQuerySchema = z.object({
  q: z.string().trim().max(60).default(''),
  status: z.enum(['', 'active', 'suspicious', 'cancelled']).default(''),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type KonkursListQuery = z.infer<typeof konkursListQuerySchema>;
