import { createElement, lazy, Suspense, useState, type ReactNode } from 'react';

// Nakladnoy oynasi (pdf.js) — alohida chunk, faqat bosilganda (docs/15 §C).
const InvoiceSheet = lazy(() =>
  import('@barff/core/receipt').then((m) => ({ default: m.InvoiceSheet })),
);

/**
 * B44: nakladnoy — oldindan ko'rish, printerdan (qog'oz kuryerga), rasm, PDF.
 * `open(id, number)` va sahifaga qo'yiladigan `sheet`.
 */
export function useInvoiceSheet(): {
  open: (orderId: string, number: string) => void;
  sheet: ReactNode;
} {
  const [target, setTarget] = useState<{ orderId: string; number: string } | null>(null);
  return {
    open: (orderId, number) => {
      setTarget({ orderId, number });
    },
    sheet: target
      ? createElement(
          Suspense,
          { fallback: null },
          createElement(InvoiceSheet, {
            orderId: target.orderId,
            number: target.number,
            onClose: () => {
              setTarget(null);
            },
          }),
        )
      : null,
  };
}
