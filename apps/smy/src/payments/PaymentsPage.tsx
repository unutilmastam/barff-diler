import { openReceipt, SubscriptionPaymentList, useSession } from '@barff/core';
import type { SubscriptionPayment } from '@barff/shared';
import { ErrorState, PageBody, PageHeader, Skeleton, SkeletonGroup, toast } from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { vendorPaymentsQuery } from '../api';

/** SMY Control → To'lovlar: tarix + kvitansiya PDF (docs/09 §7). */
export function PaymentsPage() {
  const { t } = useTranslation();
  const session = useSession();
  const payments = useQuery(vendorPaymentsQuery(session));
  const [pending, setPending] = useState<string | null>(null);

  const receipt = (p: SubscriptionPayment) => {
    setPending(p.id);
    openReceipt(session, p.id)
      .catch(() => {
        toast.error(t('license.receiptError'));
      })
      .finally(() => {
        setPending(null);
      });
  };

  return (
    <>
      <PageHeader title={t('license.payments')} />
      <PageBody className="max-w-3xl">
        {payments.isPending ? (
          <SkeletonGroup className="flex flex-col gap-2">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </SkeletonGroup>
        ) : payments.isError ? (
          <ErrorState
            title={t('license.loadError')}
            onRetry={() => void payments.refetch()}
            retrying={payments.isFetching}
          />
        ) : (
          <SubscriptionPaymentList
            items={payments.data.items}
            onReceipt={receipt}
            pendingReceiptId={pending}
          />
        )}
      </PageBody>
    </>
  );
}
