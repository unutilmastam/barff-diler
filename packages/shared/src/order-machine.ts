/**
 * Buyurtma holat mashinasi — docs/02-JARAYON-VA-ROLLAR.md §3.
 * Holat o'zgarishi FAQAT shu modul orqali (CLAUDE.md §5): server har bir o'tishni
 * `assertTransition` bilan tekshiradi, frontend tugmalarni `allowedTransitions` bilan chizadi.
 */
import { OrderStatus } from './order-status';
import { Role } from './roles';

type TransitionTable = Readonly<
  Partial<Record<OrderStatus, Readonly<Partial<Record<OrderStatus, readonly Role[]>>>>>
>;

const { ADMIN, MANAGER, DEALER, WAREHOUSE, COURIER } = Role;

export const TRANSITIONS = {
  NEW: { CONFIRMED: [ADMIN, MANAGER], REJECTED: [ADMIN, MANAGER], CANCELLED: [DEALER, ADMIN] },
  CONFIRMED: { PICKING: [WAREHOUSE], CANCELLED: [ADMIN] },
  PICKING: { READY: [WAREHOUSE], PICK_ISSUE: [WAREHOUSE] },
  PICK_ISSUE: { PICKING: [ADMIN, MANAGER], CANCELLED: [ADMIN] },
  READY: { ASSIGNED: [ADMIN, MANAGER] },
  // ASSIGNED → ASSIGNED: kuryerni almashtirish; ASSIGNED → READY: kuryerdan qaytarib olish
  ASSIGNED: { ASSIGNED: [ADMIN, MANAGER], ACCEPTED: [COURIER], READY: [ADMIN, MANAGER] },
  ACCEPTED: { ON_THE_WAY: [COURIER] },
  ON_THE_WAY: { DELIVERED: [COURIER], FAILED: [COURIER] },
  FAILED: { READY: [ADMIN, MANAGER] },
} as const satisfies TransitionTable;

const table: TransitionTable = TRANSITIONS;

/** Yakuniy holatlar — chiqish yo'q. */
export const FINAL_STATUSES: readonly OrderStatus[] = [
  OrderStatus.DELIVERED,
  OrderStatus.REJECTED,
  OrderStatus.CANCELLED,
];

/** Shu o'tishni shu rol bajara oladimi. */
export function canTransition(from: OrderStatus, to: OrderStatus, role: Role): boolean {
  return table[from]?.[to]?.includes(role) ?? false;
}

/** Holatdan rol bajara oladigan barcha o'tishlar (tugmalar uchun). */
export function allowedTransitions(from: OrderStatus, role: Role): OrderStatus[] {
  const targets = table[from];
  if (!targets) return [];
  return (Object.keys(targets) as OrderStatus[]).filter((to) => targets[to]?.includes(role));
}

/** Holatdan umuman mumkin bo'lgan o'tishlar (rolsiz). */
export function nextStatuses(from: OrderStatus): OrderStatus[] {
  return Object.keys(table[from] ?? {}) as OrderStatus[];
}

/** O'tishda majburiy izoh/sabab talab qilinadimi (docs/04 transition payload). */
export function requiresReason(to: OrderStatus): boolean {
  return to === OrderStatus.REJECTED || to === OrderStatus.FAILED;
}

export class TransitionError extends Error {
  readonly code: 'INVALID_TRANSITION' | 'FORBIDDEN_TRANSITION';
  constructor(
    readonly from: OrderStatus,
    readonly to: OrderStatus,
    readonly role: Role,
  ) {
    const exists = nextStatuses(from).includes(to);
    super(
      exists
        ? `${role} roli ${from} → ${to} o'tishini bajara olmaydi`
        : `${from} → ${to} o'tishi mavjud emas`,
    );
    this.name = 'TransitionError';
    this.code = exists ? 'FORBIDDEN_TRANSITION' : 'INVALID_TRANSITION';
  }
}

/** Ruxsat bo'lmasa TransitionError tashlaydi. */
export function assertTransition(from: OrderStatus, to: OrderStatus, role: Role): void {
  if (!canTransition(from, to, role)) throw new TransitionError(from, to, role);
}
