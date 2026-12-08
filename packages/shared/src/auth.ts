import { z } from 'zod';
import { LOCALES, ROLE_VALUES } from './enums';
import { toE164UzPhone } from './phone';

/** Parol qoidasi (docs/07 §1): kamida 8 belgi. bcrypt 72 baytdan uzunini kesadi. */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `Parol kamida ${String(PASSWORD_MIN)} belgi`)
  .max(PASSWORD_MAX, `Parol ko'pi bilan ${String(PASSWORD_MAX)} belgi`);

/** Har qanday ko'rinishdagi raqam → E.164 `+998901234567`. */
export const uzPhoneSchema = z
  .string()
  .trim()
  .max(32)
  .transform((v, ctx) => {
    const e164 = toE164UzPhone(v);
    if (!e164) {
      ctx.addIssue({ code: 'custom', message: "Telefon raqami noto'g'ri" });
      return z.NEVER;
    }
    return e164;
  });

export const loginRequestSchema = z.object({
  phone: uzPhoneSchema,
  // Login paytida faqat bo'sh emasligi tekshiriladi (eski qisqa parollar ham kirsin).
  password: z.string().min(1, 'Parolni kiriting').max(PASSWORD_MAX),
});
export type LoginRequest = z.input<typeof loginRequestSchema>;

export const changePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1, 'Joriy parolni kiriting').max(PASSWORD_MAX),
    newPassword: passwordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    path: ['newPassword'],
    error: 'Yangi parol eskisidan farq qilishi kerak',
  });
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export const updateMeRequestSchema = z.object({
  locale: z.enum(LOCALES),
});
export type UpdateMeRequest = z.infer<typeof updateMeRequestSchema>;

export const authUserSchema = z.object({
  id: z.string(),
  phone: z.string(),
  fullName: z.string(),
  role: z.enum(ROLE_VALUES),
  locale: z.enum(LOCALES),
  mustChangePassword: z.boolean(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const authTokenResponseSchema = z.object({
  accessToken: z.string(),
  /** Soniyalarda (900 = 15 daq). */
  expiresIn: z.number().int().positive(),
  user: authUserSchema,
});
export type AuthTokenResponse = z.infer<typeof authTokenResponseSchema>;

/** Access token muddati (docs/07): 15 daqiqa. */
export const ACCESS_TOKEN_TTL_SEC = 15 * 60;
/** Refresh token muddati: 30 kun. */
export const REFRESH_TOKEN_TTL_SEC = 30 * 24 * 60 * 60;
/** Refresh cookie nomi (docs/04). */
export const REFRESH_COOKIE = 'brf_rt';
