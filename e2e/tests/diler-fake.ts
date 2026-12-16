/**
 * Diler e2e uchun holatli API soxtasi (page.route): magazinlar, katalog, buyurtmalar.
 * POST /orders idempotentlikni server kabi bajaradi — bir xil `clientId` ikkinchi marta
 * kelsa, yangi buyurtma yaratmaydi (docs/13 §9). Barcha ma'lumot — MOCK.
 */
import type { Page, Route } from '@playwright/test';

export const AGENT = {
  id: '01E2EAGENT0000000000000000',
  phone: '+998900000002',
  fullName: 'MOCK Dilshod Agentov',
  role: 'AGENT',
  locale: 'uz',
  mustChangePassword: false,
};

const NOW = '2026-12-01T05:00:00.000Z';

export function shop(id: string, name: string, over: Record<string, unknown> = {}) {
  return {
    id,
    name,
    ownerFullName: 'MOCK Alisher Karimov',
    ownerPhone: '+998901112233',
    extraPhone: null,
    addressText: "Denov, Amir Temur ko'chasi, 11-uy",
    landmark: null,
    lat: 38.2672,
    lng: 67.8987,
    geoPrecision: 'exact',
    region: 'Surxondaryo viloyati',
    district: 'Denov tumani',
    photoUrl: null,
    ownerPhotoUrl: null,
    status: 'ACTIVE',
    debt: 0,
    creditLimit: 50_000_000,
    lastOrderAt: '2026-12-05T07:00:00.000Z',
    isMine: true,
    canEdit: true,
    createdByName: null,
    distanceM: 120,
    createdAt: NOW,
    updatedAt: NOW,
    ...over,
  };
}

export const SHOPS = [
  shop('01SHOPMEHROB00000000000000', 'Mehrob market'),
  shop('01SHOPBARAKA00000000000000', 'Baraka savdo'),
];

function product(n: number, slug: string, uz: string, price: number) {
  return {
    id: `01PRODUCT${String(n).padStart(17, '0')}`,
    slug,
    category: 'juice',
    name: { uz, uzCyrl: uz, ru: uz },
    flavor: slug,
    volumeMl: 1000,
    packSize: 12,
    packWeightG: null,
    shelfLifeDays: 180,
    imageUrl: `/media/e2e/${slug}.webp`,
    barcode: null,
    packPrice: price,
    availability: 'IN_STOCK',
    isMock: true,
  };
}

export const PRODUCTS = [
  product(1, 'olma', 'MOCK Olma sharbati', 180_000),
  product(2, 'apelsin', 'MOCK Apelsin sharbati', 192_000),
  product(3, 'shaftoli', 'MOCK Shaftoli nektari', 168_000),
  product(4, 'olcha', 'MOCK Olcha nektari', 204_000),
];

const CONFIG = {
  deliverySlots: ['09:00-13:00', '14:00-18:00'],
  orderCutoffTime: '23:59',
  workingDays: [1, 2, 3, 4, 5, 6, 7],
  minOrderAmount: 300_000,
  receiptEnabled: true,
  receiptFooterText: 'MOCK Xaridingiz uchun rahmat!',
  receiptWidth: 58,
  offlinePricePolicy: 'current',
  commentChips: ['Ertalab olib keling'],
};

interface OrderBody {
  clientId: string;
  shopId?: string;
  items: { productId: string; qtyPacks: number; qtyLoose?: number }[];
  deliveryDate: string;
  deliverySlot: string;
  paymentMethod: string;
  comment?: string | null;
  prepaid?: { method: string; amount: number };
}

export interface FakeApi {
  /** Server saqlagan buyurtmalar (clientId bo'yicha bitta). */
  orders: Record<string, unknown>[];
  /** POST /orders chaqiruvlari: idempotency-key va body.clientId. */
  posts: { key: string | null; clientId: string; body: OrderBody }[];
  /** true — /api so'rovlari tarmoq xatosi bilan tushadi (internet yo'q). */
  offline: boolean;
  /** Keyingi N ta POST /orders: server saqlaydi, lekin javob yo'qoladi. */
  loseResponses: number;
  /** /auth/refresh javobi kechikishi (ms) — sovuq server (B23). */
  refreshDelayMs: number;
}

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error('e2e: topilmadi');
  return v;
}

export async function mockDiler(page: Page): Promise<FakeApi> {
  const state: FakeApi = {
    orders: [],
    posts: [],
    offline: false,
    loseResponses: 0,
    refreshDelayMs: 0,
  };
  let seq = 0;

  const send = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

  const makeOrder = (body: OrderBody) => {
    seq += 1;
    const s = must(SHOPS.find((x) => x.id === body.shopId));
    const items = body.items.map((i) => {
      const p = must(PRODUCTS.find((x) => x.id === i.productId));
      return {
        productId: p.id,
        name: { uz: p.name.uz, ru: p.name.ru },
        slug: p.slug,
        volumeMl: p.volumeMl,
        imageUrl: p.imageUrl,
        qtyPacks: i.qtyPacks,
        qtyLoose: i.qtyLoose ?? 0,
        packSize: p.packSize,
        unitPrice: p.packPrice,
        lineTotal:
          p.packPrice * i.qtyPacks + (i.qtyLoose ?? 0) * Math.round(p.packPrice / p.packSize),
        pickedQty: null,
        pickedLoose: null,
        pickNote: null,
      };
    });
    const total = items.reduce((a, i) => a + i.lineTotal, 0);
    const at = new Date().toISOString();
    return {
      id: `01ORDER${String(seq).padStart(19, '0')}`,
      number: `BRF-261209-${String(seq).padStart(4, '0')}`,
      status: 'NEW',
      shopId: s.id,
      shopName: s.name,
      total,
      totalPacks: items.reduce((a, i) => a + i.qtyPacks, 0),
      paymentMethod: body.paymentMethod,
      deliveryDate: body.deliveryDate,
      deliverySlot: body.deliverySlot,
      createdAt: at,
      updatedAt: at,
      clientId: body.clientId,
      shop: {
        id: s.id,
        name: s.name,
        ownerFullName: s.ownerFullName,
        ownerPhone: s.ownerPhone,
        addressText: s.addressText,
        lat: s.lat,
        lng: s.lng,
      },
      items,
      events: [
        {
          from: null,
          to: 'NEW',
          actorName: AGENT.fullName,
          actorRole: 'AGENT',
          note: null,
          meta: null,
          at,
        },
      ],
      subtotal: total,
      discount: 0,
      paymentStatus: 'UNPAID',
      comment: body.comment ?? null,
      rejectReason: null,
      agentName: AGENT.fullName,
      courier: null,
      offlineCreatedAt: null,
      receiptCode: null,
      version: 1,
      allowedTransitions: ['CANCELLED'],
      canEdit: true,
      priceChanges: [],
    };
  };

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const key = `${req.method()} ${path}`;
    if (key === 'POST /auth/refresh') {
      if (state.refreshDelayMs > 0) await new Promise((r) => setTimeout(r, state.refreshDelayMs));
      return send(route, 200, { accessToken: 'e2e.access.token', expiresIn: 900, user: AGENT });
    }
    if (key === 'GET /auth/me') return send(route, 200, AGENT);
    if (state.offline) return route.abort('internetdisconnected');

    if (key === 'GET /agent/config') return send(route, 200, CONFIG);
    if (key === 'GET /categories') {
      return send(route, 200, [
        { slug: 'juice', name: { uz: 'Sharbatlar', ru: 'Соки' }, sort: 1, icon: null },
      ]);
    }
    if (key === 'GET /products') {
      return send(route, 200, {
        items: PRODUCTS,
        total: PRODUCTS.length,
        page: 1,
        minOrderAmount: CONFIG.minOrderAmount,
      });
    }
    if (key === 'GET /shops')
      return send(route, 200, { items: SHOPS, total: SHOPS.length, page: 1 });
    const shopMatch = /^\/shops\/([^/]+)$/.exec(path);
    if (req.method() === 'GET' && shopMatch) {
      const s = SHOPS.find((x) => x.id === shopMatch[1]);
      return s
        ? send(route, 200, s)
        : send(route, 404, { error: { code: 'NOT_FOUND', message: 'x' } });
    }
    // B45: buyurtma hujjatlari (cheklar) — bo'sh ro'yxat.
    if (req.method() === 'GET' && /^\/orders\/[^/]+\/receipts$/.test(path)) {
      return send(route, 200, []);
    }
    if (/^\/shops\/[^/]+\/frequent-products$/.test(path)) {
      return send(route, 200, { productIds: [], lastOrder: null });
    }
    if (key === 'GET /agent/home') {
      const active = state.orders;
      return send(route, 200, {
        today: {
          orders: state.orders.length,
          amount: state.orders.reduce((a, o) => a + Number(o.total), 0),
          newShops: 0,
          delivered: 0,
        },
        active: active.slice(0, 5),
        activeCount: active.length,
        nearby: SHOPS,
      });
    }
    if (key === 'GET /agent/orders') {
      return send(route, 200, {
        items: state.orders,
        total: state.orders.length,
        page: 1,
      });
    }
    if (key === 'POST /orders') {
      const body = req.postDataJSON() as OrderBody;
      state.posts.push({
        key: req.headers()['idempotency-key'] ?? null,
        clientId: body.clientId,
        body,
      });
      let order = state.orders.find((o) => o.clientId === body.clientId);
      const created = !order;
      if (!order) {
        order = makeOrder(body);
        state.orders.push(order);
      }
      if (state.loseResponses > 0) {
        state.loseResponses -= 1;
        return route.abort('connectionreset');
      }
      return send(route, created ? 201 : 200, order);
    }
    const orderMatch = /^\/orders\/([^/]+)$/.exec(path);
    if (req.method() === 'GET' && orderMatch) {
      const o = state.orders.find((x) => x.id === orderMatch[1]);
      return o
        ? send(route, 200, o)
        : send(route, 404, { error: { code: 'NOT_FOUND', message: 'x' } });
    }
    return send(route, 404, { error: { code: 'NOT_FOUND', message: 'e2e' } });
  });
  return state;
}
