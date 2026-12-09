import type { AuthSession } from '@barff/core';
import { receiptSchema, type ReceiptMethod } from '@barff/shared';

export function createReceipt(session: AuthSession, orderId: string) {
  return session.request(`/orders/${encodeURIComponent(orderId)}/receipts`, receiptSchema, {
    method: 'POST',
    body: { kind: 'ORDER' },
  });
}

/** Statistika uchun (docs/14 §5): xato bo'lsa jim — chek baribir berilgan. */
export function markPrinted(session: AuthSession, receiptId: string, method: ReceiptMethod) {
  return session
    .request(`/receipts/${encodeURIComponent(receiptId)}/printed`, null, {
      method: 'POST',
      body: { method },
    })
    .catch(() => undefined);
}

export function publicReceiptUrl(path: string): string {
  return `${window.location.origin}${path}`;
}
