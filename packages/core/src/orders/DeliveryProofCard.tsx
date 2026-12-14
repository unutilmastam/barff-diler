import type { DeliveryProof } from '@barff/shared';
import { Card, cn } from '@barff/ui';
import { Camera, PenLine } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * B39: kuryer topshirganda olgan yuk rasmi va qabul qiluvchi imzosi
 * (admin va agent buyurtma tafsilotida). Bosilsa — to'liq o'lchamda yangi oynada.
 */
export function DeliveryProofCard({ proof }: { proof: DeliveryProof | null | undefined }) {
  const { t } = useTranslation();
  if (!proof || (!proof.photoUrl && !proof.signatureUrl)) return null;
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-heading text-md font-bold">{t('orders.proof.title')}</h2>
      <div className="grid grid-cols-2 gap-3">
        {proof.photoUrl ? (
          <ProofTile
            href={proof.photoUrl}
            label={t('orders.proof.photo')}
            icon={<Camera aria-hidden />}
            className="object-cover"
          />
        ) : null}
        {proof.signatureUrl ? (
          <ProofTile
            href={proof.signatureUrl}
            label={t('orders.proof.signature')}
            icon={<PenLine aria-hidden />}
            className="bg-white object-contain p-2"
          />
        ) : null}
      </div>
      {proof.receivedBy ? (
        <p className="text-sm text-2">
          {t('orders.proof.receivedBy')}:{' '}
          <span className="font-semibold text-1">{proof.receivedBy}</span>
        </p>
      ) : null}
    </Card>
  );
}

function ProofTile({
  href,
  label,
  icon,
  className,
}: {
  href: string;
  label: string;
  icon: ReactNode;
  className: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex flex-col gap-1.5 rounded-md focus-visible:shadow-ring focus-visible:outline-none"
      aria-label={label}
    >
      <img
        src={href}
        alt={label}
        loading="lazy"
        decoding="async"
        className={cn('aspect-4/3 w-full rounded-md border border-border', className)}
      />
      <span className="flex items-center gap-1.5 text-sm font-medium text-2 [&_svg]:size-4">
        {icon}
        {label}
      </span>
    </a>
  );
}
