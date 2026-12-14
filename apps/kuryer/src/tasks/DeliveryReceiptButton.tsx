import { errorMessage, orderReceiptsKey, useSession } from '@barff/core';
import type { Receipt } from '@barff/shared';
import { Button, toast, type ButtonProps } from '@barff/ui';
import { useQueryClient } from '@tanstack/react-query';
import { ReceiptText } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';

// Chek oynasi (QR, ESC/POS, canvas) — alohida chunk, faqat bosilganda (docs/15 §C).
const ReceiptSheet = lazy(() =>
  import('@barff/core/receipt').then((m) => ({ default: m.ReceiptSheet })),
);

/** Yetkazish cheki (docs/14 §3) — admin yoqqan bo'lsa, "Topshirildi" dan keyin. */
export function DeliveryReceiptButton({
  orderId,
  phone,
  variant = 'secondary',
}: {
  orderId: string;
  phone: string;
  variant?: ButtonProps['variant'];
}) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);

  const open = async () => {
    setBusy(true);
    try {
      const { createReceipt } = await import('@barff/core/receipt');
      setReceipt(await createReceipt(session, orderId, 'DELIVERY'));
      // B45: Hujjatlar ro'yxati yangilansin.
      void qc.invalidateQueries({ queryKey: orderReceiptsKey(orderId) });
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant={variant}
        size="lg"
        fullWidth
        loading={busy}
        iconLeft={<ReceiptText aria-hidden className="size-5" />}
        onClick={() => void open()}
      >
        {t('courier.receipt.button')}
      </Button>
      {receipt ? (
        <Suspense fallback={null}>
          <ReceiptSheet
            receipt={receipt}
            phone={phone}
            defaultWidth={58}
            onClose={() => {
              setReceipt(null);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
