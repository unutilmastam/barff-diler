import { errorMessage, orderReceiptsKey, useSession } from '@barff/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { agentConfigQuery } from '../api';
import type { OrderDetail, Receipt } from '@barff/shared';
import { Button, toast } from '@barff/ui';
import { ReceiptText } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';

// Chek oynasi (QR, ESC/POS, canvas) — alohida chunk, faqat bosilganda (docs/15 §C).
const ReceiptSheet = lazy(() =>
  import('@barff/core/receipt').then((m) => ({ default: m.ReceiptSheet })),
);

/** [Chek berish] (docs/14 §1): muvaffaqiyat ekrani va buyurtma sahifasida. */
export function ReceiptButton({ order, className }: { order: OrderDetail; className?: string }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const config = useQuery(agentConfigQuery(session));
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);

  const open = async () => {
    setBusy(true);
    try {
      const { createReceipt } = await import('@barff/core/receipt');
      setReceipt(await createReceipt(session, order.id, 'ORDER'));
      // B45: Hujjatlar ro'yxati yangilansin.
      void qc.invalidateQueries({ queryKey: orderReceiptsKey(order.id) });
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant="secondary"
        size="lg"
        loading={busy}
        iconLeft={<ReceiptText aria-hidden className="size-5" />}
        onClick={() => void open()}
        {...(className ? { className } : {})}
      >
        {t('receipt.button')}
      </Button>
      {receipt ? (
        <Suspense fallback={null}>
          <ReceiptSheet
            receipt={receipt}
            phone={order.shop.ownerPhone}
            defaultWidth={config.data?.receiptWidth ?? 58}
            onClose={() => {
              setReceipt(null);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
