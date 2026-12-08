/**
 * Seed ma'lumotlari — HAMMASI MOCK (CLAUDE.md §15): narxlar, telefonlar, manzillar, kompaniyalar
 * to'qima. Haqiqiy assortiment/narxlar BARFF tasdiqlagach almashtiriladi (SAVOLLAR #1, #2).
 * `qulupnay-ananas` ishlatilmaydi (SAVOLLAR #9).
 */
import type { Role } from '@barff/shared';

export const MOCK_REGION = 'Surxondaryo';

export interface SeedUser {
  key: string;
  phone: string;
  fullName: string;
  role: Role;
  vehicle?: string;
}

export const SEED_STAFF: SeedUser[] = [
  { key: 'admin', phone: '+998900000001', fullName: 'MOCK Admin', role: 'ADMIN' },
  { key: 'manager', phone: '+998900000002', fullName: 'MOCK Menejer', role: 'MANAGER' },
  { key: 'warehouse', phone: '+998900000003', fullName: 'MOCK Omborchi', role: 'WAREHOUSE' },
  {
    key: 'courier1',
    phone: '+998900000004',
    fullName: 'MOCK Kuryer 1',
    role: 'COURIER',
    vehicle: 'MOCK Damas 00 A 000 AA',
  },
  {
    key: 'courier2',
    phone: '+998900000005',
    fullName: 'MOCK Kuryer 2',
    role: 'COURIER',
    vehicle: 'MOCK Labo 00 B 000 BB',
  },
];

export interface SeedDealer {
  companyName: string;
  district: string;
  contactName: string;
  phone: string;
  priceList: 'wholesale' | 'vip';
  creditLimit: number;
  address: { label: string; text: string; landmark: string; lat: number; lng: number };
}

/** Surxondaryo tumanlari; koordinatalar — tuman markazi atrofida taxminiy (MOCK). */
export const SEED_DEALERS: SeedDealer[] = [
  {
    companyName: 'MOCK Denov Savdo',
    district: 'Denov',
    contactName: 'MOCK Diler 1',
    phone: '+998900000011',
    priceList: 'wholesale',
    creditLimit: 10_000_000,
    address: {
      label: "Asosiy do'kon",
      text: 'MOCK Denov sh., namuna ko‘chasi, 1',
      landmark: 'MOCK: bozor yonida',
      lat: 38.2667,
      lng: 67.8964,
    },
  },
  {
    companyName: 'MOCK Termiz Market',
    district: 'Termiz',
    contactName: 'MOCK Diler 2',
    phone: '+998900000012',
    priceList: 'vip',
    creditLimit: 20_000_000,
    address: {
      label: 'Ombor',
      text: 'MOCK Termiz sh., namuna ko‘chasi, 2',
      landmark: 'MOCK: avtovokzal yaqinida',
      lat: 37.2242,
      lng: 67.2783,
    },
  },
  {
    companyName: 'MOCK Sherobod Ulgurji',
    district: 'Sherobod',
    contactName: 'MOCK Diler 3',
    phone: '+998900000013',
    priceList: 'wholesale',
    creditLimit: 0,
    address: {
      label: "Do'kon",
      text: 'MOCK Sherobod sh., namuna ko‘chasi, 3',
      landmark: 'MOCK: markaziy maydon',
      lat: 37.6667,
      lng: 67.0,
    },
  },
];

export const SEED_CATEGORIES = [
  {
    slug: 'klassik',
    nameUz: 'Klassik (MOCK)',
    nameRu: 'Классические (MOCK)',
    sort: 1,
    icon: 'juice-bottle',
  },
  {
    slug: 'premium',
    nameUz: 'Premium (MOCK)',
    nameRu: 'Премиум (MOCK)',
    sort: 2,
    icon: 'juice-crate',
  },
] as const;

export interface SeedProduct {
  flavor: string;
  category: (typeof SEED_CATEGORIES)[number]['slug'];
  nameUz: string;
  nameUzCyrl: string;
  nameRu: string;
  /** MOCK: 1 yashik narxi (ulgurji), so'm. */
  packPrice: number;
  onHand: number;
  location: string;
}

/** assets/products/<flavor>/<flavor>-350-front.png — 6 ta mahsulot (qulupnay-ananas emas). */
export const SEED_PRODUCTS: SeedProduct[] = [
  {
    flavor: 'granat',
    category: 'premium',
    nameUz: 'Anor sharbati',
    nameUzCyrl: 'Анор шарбати',
    nameRu: 'Гранатовый сок',
    packPrice: 156_000,
    onHand: 80,
    location: 'A-01',
  },
  {
    flavor: 'apelsin',
    category: 'klassik',
    nameUz: 'Apelsin sharbati',
    nameUzCyrl: 'Апелсин шарбати',
    nameRu: 'Апельсиновый сок',
    packPrice: 132_000,
    onHand: 120,
    location: 'A-02',
  },
  {
    flavor: 'olcha',
    category: 'premium',
    nameUz: 'Olcha sharbati',
    nameUzCyrl: 'Олча шарбати',
    nameRu: 'Вишнёвый сок',
    packPrice: 144_000,
    onHand: 60,
    location: 'A-03',
  },
  {
    flavor: 'shaftoli',
    category: 'premium',
    nameUz: 'Shaftoli sharbati',
    nameUzCyrl: 'Шафтоли шарбати',
    nameRu: 'Персиковый сок',
    packPrice: 138_000,
    onHand: 8,
    location: 'B-01',
  },
  {
    flavor: 'olma',
    category: 'klassik',
    nameUz: 'Olma sharbati',
    nameUzCyrl: 'Олма шарбати',
    nameRu: 'Яблочный сок',
    packPrice: 120_000,
    onHand: 150,
    location: 'B-02',
  },
  {
    flavor: 'multifrukt',
    category: 'klassik',
    nameUz: 'Multifrukt sharbati',
    nameUzCyrl: 'Мултифрукт шарбати',
    nameRu: 'Мультифруктовый сок',
    packPrice: 126_000,
    onHand: 0,
    location: 'B-03',
  },
];

export const MOCK_VOLUME_ML = 350;
export const MOCK_PACK_SIZE = 12;
/** VIP narx turi — ulgurjidan 5% arzon (MOCK). */
export const VIP_DISCOUNT_PERCENT = 5;

export const SEED_SETTINGS: Record<string, unknown> = {
  mock_data: true,
  min_order_amount: 500_000,
  delivery_slots: ['09:00-12:00', '12:00-15:00', '15:00-18:00'],
  order_cutoff_time: '17:00',
  working_days: [1, 2, 3, 4, 5, 6],
};
