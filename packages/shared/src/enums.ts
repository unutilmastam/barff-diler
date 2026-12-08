/**
 * Baza enumlari — docs/03-MALUMOTLAR-BAZASI.md. Drizzle sxemasi va Zod sxemalari
 * shu kortejlardan foydalanadi (yagona manba).
 */
export const ROLE_VALUES = ['DEALER', 'ADMIN', 'MANAGER', 'WAREHOUSE', 'COURIER', 'OWNER'] as const;

export const ORDER_STATUS_VALUES = [
  'NEW',
  'CONFIRMED',
  'PICKING',
  'PICK_ISSUE',
  'READY',
  'ASSIGNED',
  'ACCEPTED',
  'ON_THE_WAY',
  'DELIVERED',
  'FAILED',
  'REJECTED',
  'CANCELLED',
] as const;

export const LOCALES = ['uz', 'uz-Cyrl', 'ru'] as const;
export type Locale = (typeof LOCALES)[number];

export const COURIER_STATUSES = ['FREE', 'BUSY', 'OFF'] as const;
export type CourierStatus = (typeof COURIER_STATUSES)[number];

export const DEALER_STATUSES = ['PENDING', 'ACTIVE', 'BLOCKED'] as const;
export type DealerStatus = (typeof DEALER_STATUSES)[number];

export const PAYMENT_METHODS = ['CASH', 'TRANSFER', 'CREDIT', 'ONLINE'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ['UNPAID', 'PARTIAL', 'PAID'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const STOCK_MOVEMENT_TYPES = [
  'IN',
  'OUT',
  'RESERVE',
  'UNRESERVE',
  'ADJUST',
  'RETURN',
] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const ORDER_FILE_KINDS = [
  'PROOF_PHOTO',
  'SIGNATURE',
  'PACKED_PHOTO',
  'INVOICE_PDF',
] as const;
export type OrderFileKind = (typeof ORDER_FILE_KINDS)[number];

export const TRIP_STATUSES = ['PLANNED', 'ACTIVE', 'DONE'] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];

export const LEDGER_ENTRY_TYPES = [
  'ORDER_DEBIT',
  'PAYMENT_CASH',
  'PAYMENT_TRANSFER',
  'PAYMENT_ONLINE',
  'ADJUSTMENT',
  'REFUND',
] as const;
export type LedgerEntryType = (typeof LEDGER_ENTRY_TYPES)[number];

export const APPLICATION_STATUSES = ['NEW', 'APPROVED', 'DECLINED'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
