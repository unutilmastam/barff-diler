import { Navigate } from '@tanstack/react-router';
import {
  licensePaymentsQuery,
  licenseStatusQuery,
  LicenseStatusCard,
  openReceipt,
  SubscriptionPaymentList,
  useAuth,
} from '@barff/core';
import { VENDOR_CONTACT, type SubscriptionPayment } from '@barff/shared';
import {
  buttonClass,
  Card,
  ErrorState,
  PageBody,
  PageHeader,
  Skeleton,
  SkeletonCard,
  SkeletonGroup,
  toast,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Info, Phone, Send } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Admin → Sozlamalar → Obuna (docs/09 §7): faqat ko'rish. Uzaytirish — faqat SMY (VENDOR).
 * ADMIN va OWNER ko'radi; kvitansiya PDF — ADMIN (server ham tekshiradi).
 */
export function SubscriptionPage() {
  const { t } = useTranslation();
  const { session, user } = useAuth();
  const status = useQuery({ ...licenseStatusQuery(session, user?.id ?? ''), enabled: !!user });
  const payments = useQuery(licensePaymentsQuery(session));
  const [pending, setPending] = useState<string | null>(null);

  // B64: SMY Control bo'limni yashirgan — havola orqali ham ochilmaydi.
  if (status.data?.subscriptionNavHidden) return <Navigate to="/" replace />;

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
      <PageHeader title={t('license.title')} />
      <PageBody className="flex max-w-3xl flex-col gap-6">
        {status.isPending ? (
          <SkeletonGroup>
            <SkeletonCard className="h-48" />
          </SkeletonGroup>
        ) : status.isError ? (
          <ErrorState
            title={t('license.loadError')}
            onRetry={() => void status.refetch()}
            retrying={status.isFetching}
          />
        ) : (
          <LicenseStatusCard
            state={status.data.state}
            reason={status.data.reason}
            paidUntil={status.data.paidUntil}
            daysLeft={status.data.daysLeft}
            graceDaysLeft={status.data.graceDaysLeft}
            plan={status.data.fee?.plan}
            monthlyFee={status.data.fee?.monthlyFee}
          />
        )}

        <Card padding="lg" className="flex flex-col gap-3">
          <p className="flex items-start gap-2 text-sm text-2">
            <Info aria-hidden size={18} className="mt-0.5 shrink-0 text-info" />
            {t('license.readOnly')}
          </p>
          <div className="flex flex-col gap-1">
            <span className="text-[13px] font-medium text-3">{t('license.contacts')}</span>
            <span className="font-semibold text-1">
              {VENDOR_CONTACT.name} · {VENDOR_CONTACT.brand}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`tel:${VENDOR_CONTACT.phone}`} className={buttonClass('secondary')}>
              <Phone aria-hidden size={20} />
              {VENDOR_CONTACT.phone}
            </a>
            <a
              href={`https://t.me/${VENDOR_CONTACT.telegram}`}
              target="_blank"
              rel="noreferrer"
              className={buttonClass('secondary')}
            >
              <Send aria-hidden size={20} />
              {t('license.telegram')}
            </a>
          </div>
        </Card>

        <section className="flex flex-col gap-3" aria-labelledby="sub-payments">
          <h2 id="sub-payments" className="text-lg font-semibold text-1">
            {t('license.payments')}
          </h2>
          {payments.isPending ? (
            <SkeletonGroup className="flex flex-col gap-2">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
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
              pendingReceiptId={pending}
              {...(user?.role === 'ADMIN' ? { onReceipt: receipt } : {})}
            />
          )}
        </section>
      </PageBody>
    </>
  );
}
