import {
  formatCalendarDate,
  licenseStatusSchema,
  subscriptionPaymentListSchema,
  tashkentDate,
} from '@barff/shared';
import { queryOptions } from '@tanstack/react-query';
import type { AuthSession } from '../auth/session';

/** Ilova ochilganda va har 5 daqiqada tekshiriladi (docs/09 §3.5). */
export const LICENSE_POLL_MS = 5 * 60_000;

export const licenseStatusQuery = (session: AuthSession, userId: string) =>
  queryOptions({
    queryKey: ['license', 'status', userId],
    queryFn: ({ signal }) => session.request('/license/status', licenseStatusSchema, { signal }),
    staleTime: 60_000,
    refetchInterval: LICENSE_POLL_MS,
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
export async function openReceipt(session: AuthSession, paymentId: string): Promise<void> {
  // Oynani darhol ochamiz (iOS Safari popup blokerini chetlab o'tish), keyin manzil beriladi.
  const win = window.open('', '_blank');
  try {
    const blob = await session.download(`/vendor/payments/${paymentId}/receipt.pdf`);
    const url = URL.createObjectURL(blob);
    if (win) win.location.href = url;
    else window.location.assign(url);
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 60_000);
  } catch (e) {
    win?.close();
    throw e;
  }
}
