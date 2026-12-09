import type { DispatchOrder } from '@barff/shared';
import { useDraggable } from '@dnd-kit/core';

/** Kuryer kartasi (drop zona) id prefiksi. */
export const COURIER_DROP_PREFIX = 'courier:';

export interface DragData {
  orderId: string;
}

export const isDragData = (v: unknown): v is DragData =>
  typeof v === 'object' && v !== null && 'orderId' in v && typeof v.orderId === 'string';

/** Sudraladigan buyurtma (navbatdagi karta yoki reysdagi qator). */
export function useOrderDrag(order: DispatchOrder, disabled: boolean) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `order:${order.id}`,
    data: { orderId: order.id } satisfies DragData,
    disabled,
  });
  // Ushlagich (handle) propslari — klaviatura va sensorlar shu elementda.
  return { handle: { ...attributes, ...listeners }, setNodeRef, isDragging };
}
