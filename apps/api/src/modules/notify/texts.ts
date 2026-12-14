import {
  formatMoney,
  formatQty,
  latinToCyrillic,
  type FailReason,
  type Locale,
  type NotificationEvent,
  type PaymentMethod,
} from '@barff/shared';
import { esc } from '../../lib/telegram-api';

/**
 * Bildirishnoma matnlari (docs/12 §4): foydalanuvchi tilida — o'zbek (lotin) asosiy, rus,
 * o'zbek kirill (lotindan transliteratsiya). Pul `1 250 000 so'm`, vaqt Asia/Tashkent.
 */

export interface OrderBrief {
  id: number;
  publicId: string;
  number: string;
  shopName: string;
  address: string;
  landmark: string | null;
  lat: number;
  lng: number;
  total: number;
  paymentMethod: PaymentMethod;
  deliveryDate: string;
  deliverySlot: string;
  agentName: string | null;
  courierName: string | null;
  courierPhone: string | null;
  rejectReason: string | null;
  items: { name: string; nameRu: string; packs: number; loose: number }[];
}

export interface EventExtra {
  /** Rad/yetkazilmadi sababi, kamomad izohi. */
  note?: string | null;
  failReason?: FailReason | null;
  /** Eslatmalar: necha daqiqa. */
  minutes?: number;
}

type Lang = 'uz' | 'ru';
const lang = (l: Locale): Lang => (l === 'ru' ? 'ru' : 'uz');

export function money(v: number, l: Locale): string {
  const s = formatMoney(v);
  return lang(l) === 'ru' ? s.replace(/so[‘'ʻ]m$/, 'сум') : s;
}

/** `2026-12-10` → `10.12` */
function day(d: string): string {
  const [, m, dd] = d.split('-');
  return `${dd ?? ''}.${m ?? ''}`;
}

const PAY: Record<Lang, Record<PaymentMethod, string>> = {
  uz: { CASH: 'Naqd', TRANSFER: "O'tkazma", CREDIT: 'Qarzga', ONLINE: 'Onlayn' },
  ru: { CASH: 'Наличные', TRANSFER: 'Перечисление', CREDIT: 'В долг', ONLINE: 'Онлайн' },
};

const FAIL: Record<Lang, Record<FailReason, string>> = {
  uz: {
    CLOSED: 'Magazin yopiq',
    NO_ANSWER: 'Telefonga javob yo‘q',
    REFUSED: 'Qabul qilmadi',
    WRONG_ADDRESS: 'Manzil noto‘g‘ri',
    OTHER: 'Boshqa sabab',
  },
  ru: {
    CLOSED: 'Магазин закрыт',
    NO_ANSWER: 'Не отвечает',
    REFUSED: 'Отказ',
    WRONG_ADDRESS: 'Неверный адрес',
    OTHER: 'Другая причина',
  },
};

type Pair = Record<Lang, (o: OrderBrief, x: EventExtra, l: Locale) => [string, string | null]>;

const ORDER_TEXTS: Partial<Record<NotificationEvent, Pair>> = {
  ORDER_NEW: {
    uz: (o, _x, l) => [
      `Yangi buyurtma ${o.number}`,
      `${o.shopName} · ${money(o.total, l)} · ${PAY.uz[o.paymentMethod]}`,
    ],
    ru: (o, _x, l) => [
      `Новый заказ ${o.number}`,
      `${o.shopName} · ${money(o.total, l)} · ${PAY.ru[o.paymentMethod]}`,
    ],
  },
  ORDER_CONFIRMED: {
    uz: (o) => [`${o.number} tasdiqlandi`, `${o.shopName} · yetkazish ${day(o.deliveryDate)}`],
    ru: (o) => [`${o.number} подтверждён`, `${o.shopName} · доставка ${day(o.deliveryDate)}`],
  },
  ORDER_REJECTED: {
    uz: (o, x) => [
      `${o.number} rad etildi`,
      `${o.shopName}. Sabab: ${x.note ?? o.rejectReason ?? '—'}`,
    ],
    ru: (o, x) => [
      `${o.number} отклонён`,
      `${o.shopName}. Причина: ${x.note ?? o.rejectReason ?? '—'}`,
    ],
  },
  WAREHOUSE_TASK: {
    uz: (o) => [
      `Yig'ish: ${o.number}`,
      `${o.shopName} · ${day(o.deliveryDate)} ${o.deliverySlot} · ${packs(o)}`,
    ],
    ru: (o) => [
      `Сборка: ${o.number}`,
      `${o.shopName} · ${day(o.deliveryDate)} ${o.deliverySlot} · ${packs(o, true)}`,
    ],
  },
  PICK_ISSUE: {
    uz: (o, x) => [`${o.number}: kamomad bor`, `${o.shopName}${x.note ? ` — ${x.note}` : ''}`],
    ru: (o, x) => [`${o.number}: недостача`, `${o.shopName}${x.note ? ` — ${x.note}` : ''}`],
  },
  ORDER_READY: {
    uz: (o) => [`${o.number} tayyor`, `${o.shopName} — kuryerga beriladi`],
    ru: (o) => [`${o.number} готов`, `${o.shopName} — передаётся курьеру`],
  },
  COURIER_ASSIGNED: {
    uz: (o, _x, l) => [
      `${o.number}: kuryerga berildi`,
      `${o.shopName} · ${o.courierName ?? ''} · ${payLine('uz', o, l)}`,
    ],
    ru: (o, _x, l) => [
      `${o.number}: передан курьеру`,
      `${o.shopName} · ${o.courierName ?? ''} · ${payLine('ru', o, l)}`,
    ],
  },
  ON_THE_WAY: {
    uz: (o) => [
      `${o.number} yo'lda`,
      `Kuryer: ${o.courierName ?? '—'}${o.courierPhone ? `, ${o.courierPhone}` : ''}`,
    ],
    ru: (o) => [
      `${o.number} в пути`,
      `Курьер: ${o.courierName ?? '—'}${o.courierPhone ? `, ${o.courierPhone}` : ''}`,
    ],
  },
  DELIVERED: {
    uz: (o, _x, l) => [`${o.number} yetkazildi`, `${o.shopName} · ${money(o.total, l)}`],
    ru: (o, _x, l) => [`${o.number} доставлен`, `${o.shopName} · ${money(o.total, l)}`],
  },
  FAILED: {
    uz: (o, x) => [
      `${o.number} yetkazilmadi`,
      `${o.shopName}. ${x.failReason ? FAIL.uz[x.failReason] : ''}${x.note ? ` — ${x.note}` : ''}`,
    ],
    ru: (o, x) => [
      `${o.number} не доставлен`,
      `${o.shopName}. ${x.failReason ? FAIL.ru[x.failReason] : ''}${x.note ? ` — ${x.note}` : ''}`,
    ],
  },
  ORDER_STALE: {
    uz: (o, x) => [
      `${o.number} ${String(x.minutes ?? 30)} daqiqadan beri tasdiqlanmagan`,
      `${o.shopName} · ${money(o.total, 'uz')}`,
    ],
    ru: (o, x) => [
      `${o.number} не подтверждён ${String(x.minutes ?? 30)} мин`,
      `${o.shopName} · ${money(o.total, 'ru')}`,
    ],
  },
  ACCEPT_LATE: {
    uz: (o, x) => [
      `Kuryer ${String(x.minutes ?? 15)} daqiqada qabul qilmadi`,
      `${o.number} · ${o.courierName ?? '—'}`,
    ],
    ru: (o, x) => [
      `Курьер не принял за ${String(x.minutes ?? 15)} мин`,
      `${o.number} · ${o.courierName ?? '—'}`,
    ],
  },
};

const RU_QTY = { pack: 'бл.', piece: 'шт.' };

/** Buyurtma yuki: "5 blok + 3 dona" (ru: "5 бл. + 3 шт."). */
function packs(o: OrderBrief, ru = false): string {
  const p = o.items.reduce((a, i) => a + i.packs, 0);
  const l = o.items.reduce((a, i) => a + i.loose, 0);
  return ru ? formatQty(p, l, RU_QTY) : formatQty(p, l);
}

function payLine(l: Lang, o: OrderBrief, loc: Locale): string {
  if (o.paymentMethod === 'CASH')
    return l === 'ru' ? `наличные ${money(o.total, loc)}` : `naqd ${money(o.total, loc)}`;
  return PAY[l][o.paymentMethod];
}

const localize = (s: string, l: Locale) => (l === 'uz-Cyrl' ? latinToCyrillic(s) : s);

/** Ilova ichidagi va push matni. */
export function orderText(
  event: NotificationEvent,
  o: OrderBrief,
  x: EventExtra,
  l: Locale,
): { title: string; body: string | null } {
  const pair = ORDER_TEXTS[event];
  if (!pair) return { title: o.number, body: null };
  const [title, body] = pair[lang(l)](o, x, l);
  return { title: localize(title, l), body: body ? localize(body, l) : null };
}

const yandexRoute = (o: OrderBrief) =>
  `https://yandex.uz/maps/?rtext=~${String(o.lat)},${String(o.lng)}&rtt=auto`;

/**
 * Telegram matni (HTML): sarlavha + kerakli tafsilotlar (docs/12 §3) —
 * yangi buyurtma/ombor: tarkib; kuryer: manzil, yuk, vaqt, to'lov bloki.
 */
export function orderTelegram(
  event: NotificationEvent,
  o: OrderBrief,
  x: EventExtra,
  l: Locale,
): string {
  const { title, body } = orderText(event, o, x, l);
  const L = lang(l);
  const lines = [`<b>${esc(title)}</b>`];
  if (body) lines.push(esc(body));
  const t = (uz: string, ru: string) => localize(L === 'ru' ? ru : uz, l);
  if (event === 'ORDER_NEW' || event === 'WAREHOUSE_TASK') {
    lines.push('');
    for (const i of o.items.slice(0, 15))
      lines.push(
        `• ${esc(L === 'ru' ? i.nameRu : i.name)} — ${t(formatQty(i.packs, i.loose), formatQty(i.packs, i.loose, RU_QTY))}`,
      );
    if (o.items.length > 15) lines.push(`… +${String(o.items.length - 15)}`);
    lines.push('');
    lines.push(`${t('Yetkazish', 'Доставка')}: ${day(o.deliveryDate)} ${esc(o.deliverySlot)}`);
    if (o.agentName) lines.push(`${t('Agent', 'Агент')}: ${esc(o.agentName)}`);
    lines.push(`<a href="${yandexRoute(o)}">${esc(o.address)}</a>`);
  }
  if (event === 'COURIER_ASSIGNED') {
    lines.push('');
    lines.push(`${esc(o.address)}${o.landmark ? ` (${esc(o.landmark)})` : ''}`);
    lines.push(
      `${t('Yuk', 'Груз')}: ${t(packs(o), packs(o, true))} · ${day(o.deliveryDate)} ${esc(o.deliverySlot)}`,
    );
    lines.push(
      o.paymentMethod === 'CASH'
        ? `<b>${t('Naqd olinadi', 'Получить наличными')}: ${money(o.total, l)}</b>`
        : `${t('Naqd olinmaydi', 'Наличные не брать')} — ${PAY[L][o.paymentMethod]}`,
    );
  }
  return lines.join('\n');
}

export { yandexRoute };

/** Bot interfeysi matnlari. */
export const BOT = {
  start: (l: Locale, name: string) =>
    localize(
      lang(l) === 'ru'
        ? `Здравствуйте, ${name}! Уведомления BARFF будут приходить сюда.`
        : `Assalomu alaykum, ${name}! BARFF bildirishnomalari shu yerga keladi.`,
      l,
    ),
  linked: (l: Locale, name: string) =>
    localize(lang(l) === 'ru' ? `Аккаунт подключён ✓ ${name}` : `Hisob ulandi ✓ ${name}`, l),
  notLinked:
    "Hisobingiz ulanmagan. Admin bergan maxfiy kalitni yuboring yoki ilovada Profil → «Telegram'ni ulash» tugmasini bosing.\n\nАккаунт не подключён. Отправьте ключ от администратора или в приложении: Профиль → «Подключить Telegram».",
  askKey:
    'Assalomu alaykum! BARFF hodimi sifatida ulanish uchun admin bergan maxfiy kalitni yuboring (masalan: ABCD-EFGH-JKLM).\n\nЗдравствуйте! Отправьте секретный ключ сотрудника, который выдал администратор.',
  keyInvalid: 'Kalit noto‘g‘ri. Admin bergan kalitni tekshirib, qayta yuboring.\n\nНеверный ключ.',
  keyBlocked:
    'Juda ko‘p noto‘g‘ri urinish. 1 soatdan keyin qayta urinib ko‘ring.\n\nСлишком много попыток. Попробуйте через час.',
  askContact:
    'Kalit qabul qilindi. Endi pastdagi tugma orqali telefon raqamingizni yuboring — u ilovadagi raqamingiz bilan solishtiriladi.\n\nКлюч принят. Отправьте свой номер кнопкой ниже — он будет сверен с номером в приложении.',
  shareContact: 'Telefon raqamni yuborish / Отправить номер',
  keyFirst: 'Avval admin bergan maxfiy kalitni yuboring. / Сначала отправьте ключ.',
  contactNotOwn:
    'Faqat o‘zingizning raqamingizni tugma orqali yuboring. / Отправьте свой номер кнопкой.',
  phoneMismatch:
    'Bu raqam ilovada shu turdagi hodimga tegishli emas — ulanmadi. Admin bilan bog‘laning.\n\nНомер не совпадает с номером сотрудника в приложении. Обратитесь к администратору.',
  phoneOk: 'Raqam tasdiqlandi ✓ / Номер подтверждён ✓',
  purgeAsk: (hours: number) =>
    `Bot oxirgi ${String(hours)} soatda yuborgan bildirishnomalarni barcha chatlardan o‘chirasizmi? (Telegram eskiroq xabarlarni o‘chirishga ruxsat bermaydi.)`,
  purgeYes: 'Ha, o‘chirish',
  purgeNo: 'Bekor qilish',
  purgeCancelled: 'Bekor qilindi.',
  purgeDone: (deleted: number, failed: number) =>
    `O‘chirildi: ${String(deleted)}${failed > 0 ? ` · o‘chirilmadi: ${String(failed)}` : ''}`,
  settings: 'Bot sozlamalari',
  codeExpired: 'Kod eskirgan yoki ishlatilgan. Ilovadan qayta oling. / Код устарел.',
  suspended: 'Tizim vaqtincha ishlamayapti. / Система временно не работает.',
  groupLinked: (title: string) => `Guruh ulandi ✓ ${title}`,
  unknown: (l: Locale) =>
    localize(lang(l) === 'ru' ? 'Неизвестная команда.' : 'Noma’lum buyruq.', l),
  openApp: (l: Locale) => localize(lang(l) === 'ru' ? 'Открыть приложение' : 'Ilovani ochish', l),
  language: (l: Locale) => localize(lang(l) === 'ru' ? 'Выберите язык' : 'Tilni tanlang', l),
  languageSet: (l: Locale) =>
    localize(lang(l) === 'ru' ? 'Язык изменён ✓' : 'Til o‘zgartirildi ✓', l),
  noAccess: 'Ruxsat yo‘q. / Нет доступа.',
  alreadyDone: (result: string) => `Allaqachon bajarilgan: ${result}`,
  confirmed: (by: string, at: string) => `✓ Tasdiqlandi — ${by}, ${at}`,
  rejected: (by: string, at: string, reason: string) =>
    `✕ Rad etildi — ${by}, ${at}\nSabab: ${reason}`,
  accepted: (by: string, at: string) => `✓ Qabul qilindi — ${by}, ${at}`,
  chooseReason: 'Rad etish sababini tanlang:',
  stateChanged: (status: string) => `Buyurtma holati o‘zgargan: ${status}`,
  test: (title: string) => `✓ Sinov xabari — ${title}. Bot ishlayapti.`,
  soon: (l: Locale) =>
    localize(
      lang(l) === 'ru' ? 'Этот раздел появится позже.' : 'Bu bo‘lim keyinroq qo‘shiladi.',
      l,
    ),
  empty: (l: Locale) => localize(lang(l) === 'ru' ? 'Пусто.' : 'Hozircha yo‘q.', l),
} as const;

/** Holat nomi (bot "holati o'zgargan" uchun) — o'zbekcha. */
export function localizeText(s: string, l: Locale): string {
  return localize(s, l);
}
