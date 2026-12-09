import type { LastEvent, OrderStatus } from '@barff/shared';
import { useTranslation } from 'react-i18next';
import { formatTime } from './format';

const ACTION_KEY = {
  NEW: 'adminOrders.action.NEW',
  CONFIRMED: 'adminOrders.action.CONFIRMED',
  PICKING: 'adminOrders.action.PICKING',
  PICK_ISSUE: 'adminOrders.action.PICK_ISSUE',
  READY: 'adminOrders.action.READY',
  ASSIGNED: 'adminOrders.action.ASSIGNED',
  ACCEPTED: 'adminOrders.action.ACCEPTED',
  ON_THE_WAY: 'adminOrders.action.ON_THE_WAY',
  DELIVERED: 'adminOrders.action.DELIVERED',
  FAILED: 'adminOrders.action.FAILED',
  REJECTED: 'adminOrders.action.REJECTED',
  CANCELLED: 'adminOrders.action.CANCELLED',
} as const satisfies Record<OrderStatus, string>;

/** "Ombor qabul qildi — Bobur, 09:31". */
export function useLastEventText(): (ev: LastEvent | null) => string | null {
  const { t } = useTranslation();
  return (ev) =>
    ev
      ? t('adminOrders.last', {
          action: t(ACTION_KEY[ev.to]),
          name: ev.actorName?.replace(/^MOCK\s+/, '') ?? '—',
          time: formatTime(ev.at),
        })
      : null;
}
