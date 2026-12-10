/**
 * Seed ma'lumotlari — HAMMASI MOCK (CLAUDE.md §15): narxlar, telefonlar, manzillar, kompaniyalar
 * to'qima. Haqiqiy assortiment/narxlar BARFF tasdiqlagach almashtiriladi (SAVOLLAR #1, #2).
 * `qulupnay-ananas` ishlatilmaydi (SAVOLLAR #9).
 */
import {
  B10_SETTING_DEFAULTS,
  V2_SETTING_DEFAULTS,
  type GeoPrecision,
  type Role,
} from '@barff/shared';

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
  { key: 'accountant', phone: '+998900000006', fullName: 'MOCK Buxgalter', role: 'ACCOUNTANT' },
  { key: 'owner', phone: '+998900000007', fullName: 'MOCK Direktor', role: 'OWNER' },
  // v2: Diler — savdo agenti (AGENT). VENDOR seed qilinmaydi: faqat `vendor:create` CLI (docs/09).
  { key: 'agent1', phone: '+998900000011', fullName: 'MOCK Agent Jasur', role: 'AGENT' },
  { key: 'agent2', phone: '+998900000012', fullName: 'MOCK Agent Bobur', role: 'AGENT' },
];

export interface SeedShop {
  name: string;
  ownerFullName: string;
  ownerPhone: string;
  district: string;
  addressText: string;
  landmark: string;
  lat: number;
  lng: number;
  geoPrecision: GeoPrecision;
  priceList: 'wholesale' | 'vip';
  creditLimit: number;
  /** Ro'yxatdan o'tkazgan diler (SEED_STAFF kaliti). */
  createdBy: 'agent1' | 'agent2';
}

/**
 * MOCK magazinlar (v2, docs/00 §6): nom, egasi, telefon, ko'cha — to'qima.
 * Koordinatalar Denov va Termiz shahar markazi atrofida taxminiy (MOCK).
 */
export const SEED_SHOPS: SeedShop[] = [
  {
    name: 'MOCK Mehrob market',
    ownerFullName: 'MOCK Egasi 1',
    ownerPhone: '+998900000021',
    district: 'Denov',
    addressText: "MOCK Denov, Namuna ko'chasi, 1-uy",
    landmark: 'MOCK: bozor yonida',
    lat: 38.2672,
    lng: 67.8981,
    geoPrecision: 'exact',
    priceList: 'wholesale',
    creditLimit: 10_000_000,
    createdBy: 'agent1',
  },
  {
    name: "MOCK Baraka do'koni",
    ownerFullName: 'MOCK Egasi 2',
    ownerPhone: '+998900000022',
    district: 'Denov',
    addressText: "MOCK Denov, Namuna ko'chasi, 7-uy",
    landmark: 'MOCK: maktab ro‘parasida',
    lat: 38.2731,
    lng: 67.8897,
    geoPrecision: 'number',
    priceList: 'wholesale',
    creditLimit: 5_000_000,
    createdBy: 'agent1',
  },
  {
    name: 'MOCK Denov Ulgurji',
    ownerFullName: 'MOCK Egasi 3',
    ownerPhone: '+998900000023',
    district: 'Denov',
    addressText: "MOCK Denov, Namuna ko'chasi, 15-uy",
    landmark: 'MOCK: avtovokzal yaqinida',
    lat: 38.2618,
    lng: 67.9046,
    geoPrecision: 'exact',
    priceList: 'vip',
    creditLimit: 20_000_000,
    createdBy: 'agent1',
  },
  {
    name: 'MOCK Termiz Market',
    ownerFullName: 'MOCK Egasi 4',
    ownerPhone: '+998900000024',
    district: 'Termiz',
    addressText: "MOCK Termiz, Namuna ko'chasi, 2-uy",
    landmark: 'MOCK: markaziy bozor',
    lat: 37.2249,
    lng: 67.2791,
    geoPrecision: 'exact',
    priceList: 'vip',
    creditLimit: 20_000_000,
    createdBy: 'agent2',
  },
  {
    name: 'MOCK Oila supermarket',
    ownerFullName: 'MOCK Egasi 5',
    ownerPhone: '+998900000025',
    district: 'Termiz',
    addressText: "MOCK Termiz, Namuna ko'chasi, 24-uy",
    landmark: 'MOCK: kasalxona yonida',
    lat: 37.2312,
    lng: 67.2706,
    geoPrecision: 'street',
    priceList: 'wholesale',
    creditLimit: 0,
    createdBy: 'agent2',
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
  /** MOCK: 1 blok narxi (ulgurji), so'm. */
  packPrice: number;
  /** Blokda (seed.ts donaga aylantiradi). */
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

/** MOCK: oylik obuna summasi (haqiqiysi shartnomada — SAVOLLAR #29). */
export const MOCK_MONTHLY_FEE = 1_500_000;

export const SEED_SETTINGS: Record<string, unknown> = {
  ...V2_SETTING_DEFAULTS,
  ...B10_SETTING_DEFAULTS,
  mock_data: true,
  min_order_amount: 500_000,
  delivery_slots: ['09:00-12:00', '12:00-15:00', '15:00-18:00'],
  order_cutoff_time: '17:00',
  working_days: [1, 2, 3, 4, 5, 6],
};
