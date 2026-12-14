import { errorMessage, useSession } from '@barff/core';
import type { WarehouseCourier } from '@barff/shared';
import {
  Button,
  EmptyState,
  ErrorState,
  Icon,
  PlateBadge,
  Sheet,
  Skeleton,
  UserAvatar,
  cn,
  toast,
} from '@barff/ui';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { couriersQuery } from './api';
import { useOrderTransition, type TransitionTarget } from './useOrderTransition';

export interface CourierTarget extends TransitionTarget {
  number: string;
  courier: { id: string; name: string } | null;
}

/** Ombordan kuryerga berish (READY → ASSIGNED) yoki kuryerni almashtirish (ASSIGNED → ASSIGNED). */
export function CourierSheet({
  order,
  onClose,
  onAssigned,
}: {
  order: CourierTarget | null;
  onClose: () => void;
  /** Kuryer biriktirilgandan keyin (onClose dan oldin). */
  onAssigned?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={order !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={
        order?.courier
          ? t('ombor.courier.swapTitle', { number: order.number })
          : t('ombor.courier.title', { number: order?.number ?? '' })
      }
      description={order?.courier ? t('ombor.courier.current', { name: order.courier.name }) : null}
    >
      {order && (
        <CourierPicker
          order={order}
          onDone={() => {
            onAssigned?.();
            onClose();
          }}
        />
      )}
    </Sheet>
  );
}

function CourierPicker({ order, onDone }: { order: CourierTarget; onDone: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const list = useQuery(couriersQuery(session));
  const [picked, setPicked] = useState<string | null>(null);
  const assign = useOrderTransition({
    onSuccess: () => {
      toast.success(t('ombor.courier.done'));
      onDone();
    },
  });

  if (list.isPending) {
    return (
      <div className="grid gap-2" aria-busy="true">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    );
  }
  if (list.isError) {
    return (
      <ErrorState
        title={t('ombor.courier.loadError')}
        description={errorMessage(t, list.error)}
        onRetry={() => void list.refetch()}
        retrying={list.isFetching}
      />
    );
  }
  if (list.data.items.length === 0) {
    return (
      <EmptyState
        icon={<Icon.Courier aria-hidden />}
        title={t('ombor.courier.emptyTitle')}
        description={t('ombor.courier.emptyText')}
      />
    );
  }

  return (
    <div className="space-y-3">
      <ul className="grid gap-2" aria-label={t('ombor.courier.list')}>
        {list.data.items.map((c) => (
          <li key={c.id}>
            <CourierOption
              courier={c}
              current={order.courier?.id === c.id}
              selected={picked === c.id}
              onSelect={() => {
                setPicked(c.id);
              }}
            />
          </li>
        ))}
      </ul>
      <Button
        fullWidth
        size="lg"
        disabled={picked === null}
        loading={assign.isPending}
        iconLeft={<Icon.DeliveryTruck aria-hidden />}
        onClick={() => {
          if (picked) assign.mutate({ order, body: { to: 'ASSIGNED', courierId: picked } });
        }}
      >
        {order.courier ? t('ombor.courier.swap') : t('ombor.courier.give')}
      </Button>
    </div>
  );
}

const statusTone = {
  FREE: 'bg-success-soft text-success',
  BUSY: 'bg-warning-soft text-warning',
  OFF: 'bg-surface-3 text-3',
} as const;

function CourierOption({
  courier,
  current,
  selected,
  onSelect,
}: {
  courier: WarehouseCourier;
  current: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const status = courier.status ?? 'OFF';
  return (
    <button
      type="button"
      disabled={current}
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'flex min-h-16 w-full items-center gap-3 rounded-lg border bg-surface p-3 text-left',
        'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ring',
        selected ? 'border-primary bg-primary-soft' : 'border-border hover:bg-surface-2',
        current && 'opacity-60',
      )}
    >
      <span className="relative shrink-0">
        <UserAvatar name={courier.name} src={courier.avatarUrl} className="size-11" />
        {selected ? (
          <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-primary text-on-primary ring-2 ring-surface">
            <Check aria-hidden className="size-3.5" />
          </span>
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate font-semibold">{courier.name}</span>
          <span
            className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', statusTone[status])}
          >
            {t(`ombor.courier.status.${status}`)}
          </span>
          {current && <span className="text-xs text-3">{t('ombor.courier.isCurrent')}</span>}
        </span>
        <span className="block text-xs text-3">
          {[
            courier.activeOrders > 0
              ? t('ombor.courier.load', {
                  orders: courier.activeOrders,
                  packs: courier.activePacks,
                })
              : t('ombor.courier.noLoad'),
            t('ombor.courier.deliveredToday', { count: courier.deliveredToday }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {courier.vehicle ? (
          <PlateBadge value={courier.vehicle} className="mt-1 text-[11px]" />
        ) : null}
      </span>
    </button>
  );
}
