import { useCatalogFormat } from '@barff/core';
import type { StockShortage } from '@barff/shared';
import { Button, Dialog, Icon } from '@barff/ui';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOrderTransition, type TransitionTarget } from './useOrderTransition';

/**
 * "Qabul qilib yig'ish": NEW/CONFIRMED → PICKING (NEW avtomatik CONFIRMED, qoldiq band qilinadi).
 * Qoldiq yetmasa — ro'yxat va "Baribir boshlash" (kamomad tarixga yoziladi).
 */
export function StartPickButton({
  order,
  fullWidth,
  size = 'md',
}: {
  order: TransitionTarget & { number: string };
  fullWidth?: boolean;
  size?: 'md' | 'lg';
}) {
  const { t } = useTranslation();
  const fmt = useCatalogFormat();
  const navigate = useNavigate();
  const [short, setShort] = useState<StockShortage[] | null>(null);
  const start = useOrderTransition({
    onSuccess: () => {
      setShort(null);
      void navigate({ to: '/pick/$id', params: { id: order.id } });
    },
    onShortage: (lines) => {
      setShort(lines);
    },
  });

  return (
    <>
      <Button
        tone="picking"
        fullWidth={fullWidth}
        size={size}
        loading={start.isPending && short === null}
        iconLeft={<Icon.PickList aria-hidden />}
        onClick={() => {
          start.mutate({ order, body: { to: 'PICKING' } });
        }}
      >
        {t('ombor.start')}
      </Button>
      <Dialog
        open={short !== null}
        onOpenChange={(o) => {
          if (!o) setShort(null);
        }}
        title={t('ombor.shortTitle')}
        description={t('ombor.shortText', { number: order.number })}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setShort(null);
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              loading={start.isPending}
              onClick={() => {
                start.mutate({ order, body: { to: 'PICKING', allowShortage: true } });
              }}
            >
              {t('ombor.shortConfirm')}
            </Button>
          </>
        }
      >
        <ul className="space-y-1 text-sm">
          {(short ?? []).map((l) => (
            <li key={l.productId} className="flex justify-between gap-3">
              <span className="min-w-0 truncate">{l.name}</span>
              <span className="shrink-0 font-semibold tabular-nums text-danger">
                {t('ombor.shortLine', {
                  need: fmt.units(l.need, l.packSize),
                  available: fmt.units(l.available, l.packSize),
                })}
              </span>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}
