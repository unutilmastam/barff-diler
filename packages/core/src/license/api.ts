import {
  formatCalendarDate,
  licenseStatusSchema,
  subscriptionPaymentListSchema,
  tashkentDate,
} from '@barff/shared';
import { queryOptions } from '@tanstack/react-query';
import { openPdf } from '../api/pdf';
import type { AuthSession } from '../auth/session';

/** Ilova ochilganda, ilovaga qaytilganda va har daqiqada tekshiriladi (docs/09 §3.5; B117 — SMY o'zgarishlari tez). */
export const LICENSE_POLL_MS = 60_000;

export const licenseStatusQuery = (session: AuthSession, userId: string) =>
  queryOptions({
    queryKey: ['license', 'status', userId],
    queryFn: ({ signal }) => session.request('/license/status', licenseStatusSchema, { signal }),
    staleTime: 20_000,
    refetchInterval: LICENSE_POLL_MS,
    refetchOnWindowFocus: true,
    retry: 1,
  });

/** ADMIN/OWNER: to'lovlar tarixi (faqat ko'rish). */
export const licensePaymentsQuery = (session: AuthSession) =>
  queryOptions({
    queryKey: ['license', 'payments'],
    queryFn: ({ signal }) =>
      session.request('/license/payments', subscriptionPaymentListSchema, { signal }),
  });

/** ISO vaqt → "08.02.2027" (Asia/Tashkent). */
export function formatTashkentDate(iso: string): string {
  return formatCalendarDate(tashkentDate(new Date(iso)));
}

/** "2027-02-08" → "08.02.2027". */
export function formatIsoDay(ymd: string): string {
  return ymd.split('-').reverse().join('.');
}

/** Kvitansiya PDF ni yangi oynada ochadi (Bearer bilan yuklab, Blob URL). */
export function openReceipt(session: AuthSession, paymentId: string): Promise<void> {
  return openPdf(session, `/vendor/payments/${paymentId}/receipt.pdf`);
}
