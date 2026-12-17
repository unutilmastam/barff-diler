import { useAuth, type AuthSession } from '@barff/core';
import { orderDetailSchema, type LedgerOrderCreate } from '@barff/shared';

/**
 * B71/B73: "Daftardan kiritish" rejimi — akkaunt sozlamasi (`user.prefs.ledgerMode`), ya'ni bir
 * login bilan qaysi telefondan kirsa ham bir xil. Yoqilganda rasmiylashtirish qog'ozdagi eski
 * savdoni saqlaydi (sana tanlanadi, omborga yuborilmaydi).
 */
const LEGACY_KEY = 'barff-ledger-mode';

function legacyOn(): boolean {
  try {
    return localStorage.getItem(LEGACY_KEY) === '1';
  } catch {
    return false;
  }
}

export function useLedgerMode(): boolean {
  const { user } = useAuth();
  // B71 da faqat shu qurilmada saqlangan — server qiymati bo'lmasa eski belgi hisobga olinadi.
  return user?.prefs.ledgerMode ?? legacyOn();
}

export async function setLedgerMode(session: AuthSession, on: boolean): Promise<void> {
  await session.updatePrefs({ ledgerMode: on });
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // Xotira yopiq — muhim emas, server qiymati ustun.
  }
}

/** POST /orders/ledger — faqat onlayn (navbatga qo'yilmaydi). */
export function createLedgerOrder(session: AuthSession, body: LedgerOrderCreate) {
  return session.request('/orders/ledger', orderDetailSchema, {
    method: 'POST',
    body,
  });
}
