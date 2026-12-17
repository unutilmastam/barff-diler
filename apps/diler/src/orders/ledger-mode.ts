import type { AuthSession } from '@barff/core';
import { orderDetailSchema, type LedgerOrderCreate } from '@barff/shared';
import { useSyncExternalStore } from 'react';

/**
 * B71: "Daftardan kiritish" rejimi — Sozlamalarda yoqiladi (shu qurilmada). Yoqilganda
 * rasmiylashtirish qog'ozdagi eski savdoni saqlaydi (sana tanlanadi, omborga yuborilmaydi).
 */
const KEY = 'barff-ledger-mode';
const listeners = new Set<() => void>();

export function ledgerModeOn(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setLedgerMode(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // Xotira yopiq (maxfiy rejim) — o'zgarmaydi.
  }
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useLedgerMode(): boolean {
  return useSyncExternalStore(subscribe, ledgerModeOn, () => false);
}

/** POST /orders/ledger — faqat onlayn (navbatga qo'yilmaydi). */
export function createLedgerOrder(session: AuthSession, body: LedgerOrderCreate) {
  return session.request('/orders/ledger', orderDetailSchema, {
    method: 'POST',
    body,
  });
}
