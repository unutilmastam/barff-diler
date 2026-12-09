import { z } from 'zod';

/** API xato kodlari — docs/04: `{ error: { code, message, details } }`. Frontend shu kodlar bo'yicha ishlaydi. */
export const ErrorCode = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  /** Login yoki parol noto'g'ri. */
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  /** Hisob bloklangan (is_active = false). */
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  /** Parolni almashtirmaguncha boshqa amallar yopiq. */
  PASSWORD_CHANGE_REQUIRED: 'PASSWORD_CHANGE_REQUIRED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INVALID_TRANSITION: 'INVALID_TRANSITION',
  FORBIDDEN_TRANSITION: 'FORBIDDEN_TRANSITION',
  STOCK_NOT_ENOUGH: 'STOCK_NOT_ENOUGH',
  /** 50 m ichida o'xshash magazin bor (docs/13 §5.1) — `details.candidates`, `force: true` bilan o'tadi. */
  SHOP_DUPLICATE_SUSPECT: 'SHOP_DUPLICATE_SUSPECT',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  /** Obuna muddati tugagan yoki tizim bloklangan — 402 (docs/09 §3). */
  SUBSCRIPTION_EXPIRED: 'SUBSCRIPTION_EXPIRED',
  INTERNAL: 'INTERNAL',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().optional(),
  }),
});

export type ApiError = z.infer<typeof apiErrorSchema>;
