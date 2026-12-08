/**
 * MOCK — faqat /dev/ui namoyishi uchun to'qima ma'lumotlar (haqiqiy diler, narx yoki manzil emas).
 */
import { OrderStatus, PaymentBadgeKind } from '@barff/shared';

export interface MockOrder {
  id: string;
  number: string;
  dealer: string;
  boxes: number;
  total: number;
  status: OrderStatus;
  payment: PaymentBadgeKind;
}

export const MOCK_ORDERS: MockOrder[] = [
  {
    id: '45',
    number: 'BRF-0045',
    dealer: 'MOCK Termiz Market',
    boxes: 8,
    total: 2_140_000,
    status: OrderStatus.NEW,
    payment: PaymentBadgeKind.CASH,
  },
  {
    id: '44',
    number: 'BRF-0044',
    dealer: 'MOCK Sherobod Ulgurji',
    boxes: 20,
    total: 5_600_000,
    status: OrderStatus.NEW,
    payment: PaymentBadgeKind.CREDIT,
  },
  {
    id: '39',
    number: 'BRF-0039',
    dealer: 'MOCK Sariosiyo Savdo',
    boxes: 14,
    total: 3_920_000,
    status: OrderStatus.CONFIRMED,
    payment: PaymentBadgeKind.CASH,
  },
  {
    id: '35',
    number: 'BRF-0035',
    dealer: "MOCK Qumqo'rg'on Diler",
    boxes: 18,
    total: 4_860_000,
    status: OrderStatus.PICKING,
    payment: PaymentBadgeKind.CREDIT,
  },
  {
    id: '33',
    number: 'BRF-0033',
    dealer: "MOCK Jarqo'rg'on Plus",
    boxes: 10,
    total: 2_700_000,
    status: OrderStatus.PICK_ISSUE,
    payment: PaymentBadgeKind.CASH,
  },
  {
    id: '31',
    number: 'BRF-0031',
    dealer: "MOCK Sho'rchi Savdo",
    boxes: 9,
    total: 2_430_000,
    status: OrderStatus.READY,
    payment: PaymentBadgeKind.PAID,
  },
  {
    id: '42',
    number: 'BRF-0042',
    dealer: 'MOCK Denov Savdo',
    boxes: 12,
    total: 3_450_000,
    status: OrderStatus.ON_THE_WAY,
    payment: PaymentBadgeKind.CASH,
  },
  {
    id: '27',
    number: 'BRF-0027',
    dealer: 'MOCK Angor Market',
    boxes: 5,
    total: 1_300_000,
    status: OrderStatus.DELIVERED,
    payment: PaymentBadgeKind.PAID,
  },
];

export const MOCK_DEALERS = MOCK_ORDERS.map((o) => ({
  value: o.id,
  label: o.dealer,
  description: `+998 90 000 00 ${o.id}`,
}));
