import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Obuna imzosi (docs/09 §3): HMAC-SHA256, kalit — LICENSE_SECRET (faqat serverdagi .env).
 * Hujjatda `paid_until`, `plan`, `install_id`. Qo'shimcha ravishda `grace_days` va `manual_lock`
 * ham imzolanadi — aks holda bazada blokni qo'lda olib tashlash yoki imtiyozli kunlarni
 * oshirish mumkin bo'lardi (SAVOLLAR #47).
 */
export interface SignedFields {
  installId: string;
  plan: string;
  paidUntil: Date;
  graceDays: number;
  manualLock: boolean;
}

export function licensePayload(f: SignedFields): string {
  return [
    'v1',
    f.installId,
    f.plan,
    f.paidUntil.toISOString(),
    String(f.graceDays),
    f.manualLock ? '1' : '0',
  ].join('|');
}

export function signLicense(secret: string, fields: SignedFields): string {
  return createHmac('sha256', secret).update(licensePayload(fields)).digest('hex');
}

export function verifyLicense(secret: string, fields: SignedFields, signature: string): boolean {
  const expected = Buffer.from(signLicense(secret, fields), 'hex');
  const given = /^[0-9a-f]{64}$/i.test(signature) ? Buffer.from(signature, 'hex') : null;
  return given !== null && given.length === expected.length && timingSafeEqual(given, expected);
}
