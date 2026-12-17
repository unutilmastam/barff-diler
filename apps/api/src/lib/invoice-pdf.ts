/**
 * Nakladnoy (yuk xati, docs/02 §4.3) — A4, sof JS (pdf-lib, native modul yo'q).
 * Rekvizitlar `settings.company_requisites` dan (hali MOCK). Shrift — DejaVu Sans (lotin + kirill,
 * src/lib/pdf-fonts.ts): magazin nomi, manzil, izoh kirillda bo'lsa ham to'g'ri chiqadi.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  formatAmount,
  formatMoney,
  formatUzPhone,
  type CompanyRequisites,
  type MeasureUnit,
} from '@barff/shared';

/** "3", "3+5d" (blok + dona). */
const qtyCell = (l: InvoiceLine) =>
  l.qtyLoose ? `${String(l.qtyPacks)}+${String(l.qtyLoose)}d` : String(l.qtyPacks);
import { embedPdfFonts } from './pdf-fonts';

export interface InvoiceLine {
  name: string;
  volumeMl: number;
  measureUnit?: MeasureUnit;
  packSize: number;
  qtyPacks: number;
  /** Blokdan ortiq dona (bo'lmasa 0). */
  qtyLoose?: number;
  unitPrice: number;
  lineTotal: number;
}

export interface InvoiceData {
  number: string;
  /** B77: nakladnoy tartib raqami (eski/sinov buyurtmalarida bo'lmasligi mumkin). */
  invoiceNo?: number | null;
  createdAt: Date;
  requisites: CompanyRequisites;
  shopName: string;
  ownerName: string;
  ownerPhone: string;
  address: string;
  agentName: string | null;
  deliveryDate: string;
  deliverySlot: string;
  paymentMethod: string;
  comment: string | null;
  lines: InvoiceLine[];
  subtotal: number;
  discount: number;
  total: number;
}

const PAY_LABEL: Record<string, string> = {
  CASH: 'Naqd',
  CREDIT: 'Qarzga',
  TRANSFER: "O'tkazma",
  ONLINE: 'Onlayn',
};

function logoPaths(): string[] {
  const here = dirname(fileURLToPath(import.meta.url));
  // bundle: dist/server.js → dist/brand; manba: apps/api/src/lib → repo/assets/brand
  return [
    join(here, 'brand', 'barff-logo-dark-360.png'),
    resolve(here, '../../../../assets/brand/barff-logo-dark-360.png'),
  ];
}

let logoCache: Uint8Array | null | undefined;
export async function logoBytes(): Promise<Uint8Array | null> {
  if (logoCache !== undefined) return logoCache;
  const path = logoPaths().find((p) => existsSync(p));
  logoCache = path ? new Uint8Array(await readFile(path)) : null;
  return logoCache;
}

export function tashkentDateTime(d: Date): string {
  const t = new Date(d.getTime() + 5 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(t.getUTCDate())}.${pad(t.getUTCMonth() + 1)}.${String(t.getUTCFullYear())} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}

const UZ_MONTHS = [
  'yanvar',
  'fevral',
  'mart',
  'aprel',
  'may',
  'iyun',
  'iyul',
  'avgust',
  'sentabr',
  'oktabr',
  'noyabr',
  'dekabr',
];

/** «17» dekabr 2026-yil (Toshkent vaqti). */
export function uzLongDate(d: Date): string {
  const t = new Date(d.getTime() + 5 * 60 * 60 * 1000);
  return `«${String(t.getUTCDate()).padStart(2, '0')}» ${UZ_MONTHS[t.getUTCMonth()] ?? ''} ${String(t.getUTCFullYear())}-yil`;
}

/** Nakladnoyda ko'rinadigan raqam: tartib raqami (B77), bo'lmasa buyurtma raqami. */
export const invoiceLabel = (d: Pick<InvoiceData, 'invoiceNo' | 'number'>) =>
  d.invoiceNo != null ? String(d.invoiceNo) : d.number;

/** Yarim varaqqa (2 nusxa) sig'adigan qatorlar soni. */
const HALF_ROWS = 11;

/**
 * B77: BARFF zavodining "YUK XATI (NAKLADNOY)" namunasi bo'yicha (docs/mijoz-materiallari/
 * 2026-12-17-barff-nakladnoy-namuna.md): № tartib raqami, sana, yetkazib beruvchi / qabul
 * qiluvchi, jadval (№ | Tovar nomi | O'lchov birligi | Soni | Narxi | Jami summa), JAMI, imzolar.
 * Qisqa nakladnoy — bitta A4 da 2 nusxa (kesish chizig'i bilan); uzun — har nusxa alohida varaqda.
 */
export async function renderInvoicePdf(data: InvoiceData): Promise<Uint8Array> {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const label = invoiceLabel(data);
  doc.setTitle(`Nakladnoy № ${label}`);
  doc.setAuthor(data.requisites.name);
  doc.setProducer('BARFF Diler');
  const fonts = await embedPdfFonts(doc);
  const { regular, bold } = fonts;
  const ink = rgb(0.07, 0.11, 0.09);
  const muted = rgb(0.4, 0.44, 0.42);
  const grid = rgb(0.55, 0.58, 0.57);
  const headFill = rgb(0.92, 0.94, 0.97);
  const accent = rgb(0.09, 0.47, 0.95);
  const logoRaw = await logoBytes();
  const logo = logoRaw ? await doc.embedPng(logoRaw) : null;

  const W = 595;
  const H = 842;
  const left = 36;
  const right = W - 36;
  const rowH = 15;
  // Ustunlar: № | Tovar nomi | O'lchov birligi | Soni | Narxi | Jami summa
  const xs = [left, left + 24, 292, 352, 402, 476, right];

  const twoUp = data.lines.length <= HALF_ROWS;
  const rq = data.requisites;
  const supplier = [rq.name, rq.phone].filter(Boolean).join(', ');
  const receiver = `${data.shopName} (${data.ownerName}), ${formatUzPhone(data.ownerPhone)}`;
  const packs = data.lines.reduce((a, l) => a + l.qtyPacks, 0);
  const loose = data.lines.reduce((a, l) => a + (l.qtyLoose ?? 0), 0);

  const drawCopy = (
    first: ReturnType<typeof doc.addPage>,
    top: number,
    bottom: number,
    copy: 1 | 2,
  ) => {
    let page = first;
    let y = top;
    const text = (s: string, x: number, size: number, font = regular, color = ink) => {
      page.drawText(fonts.text(s), { x, y, size, font, color });
    };
    const rightText = (s: string, xr: number, size: number, font = regular, color = ink) => {
      const safe = fonts.text(s);
      page.drawText(safe, { x: xr - font.widthOfTextAtSize(safe, size), y, size, font, color });
    };
    const centerText = (s: string, size: number, font = regular, color = ink) => {
      const safe = fonts.text(s);
      const w = font.widthOfTextAtSize(safe, size);
      page.drawText(safe, { x: (left + right - w) / 2, y, size, font, color });
    };
    const clip = (s: string, width: number, size: number, font = regular) => {
      const full = fonts.text(s);
      if (font.widthOfTextAtSize(full, size) <= width) return full;
      let out = full;
      while (out.length > 1 && font.widthOfTextAtSize(`${out}...`, size) > width)
        out = out.slice(0, -1);
      return `${out}...`;
    };
    const hline = (yy: number, x1 = left, x2 = right, t = 0.6) => {
      page.drawLine({ start: { x: x1, y: yy }, end: { x: x2, y: yy }, thickness: t, color: grid });
    };
    const vlines = (y1: number, y2: number) => {
      for (const x of xs) {
        page.drawLine({ start: { x, y: y1 }, end: { x, y: y2 }, thickness: 0.6, color: grid });
      }
    };

    // Sarlavha
    if (logo) {
      const w = 46;
      page.drawImage(logo, {
        x: left,
        y: y - 30,
        width: w,
        height: w * (logo.height / logo.width),
      });
    }
    rightText(`${String(copy)}-nusxa`, right, 8, regular, muted);
    y -= 14;
    centerText(`YUK XATI (NAKLADNOY) № ${label}`, 15, bold, accent);
    y -= 16;
    centerText(`Sana: ${uzLongDate(data.createdAt)}`, 10);
    y -= 20;
    const field = (name: string, value: string) => {
      text(name, left, 9.5, bold);
      text(clip(value, right - left - 110, 9.5), left + 110, 9.5);
      y -= 13;
    };
    field('Yetkazib beruvchi:', supplier);
    field('Qabul qiluvchi:', receiver);
    field('Manzil:', data.address);
    text(
      clip(
        [
          `Buyurtma: ${data.number}`,
          data.agentName ? `Agent: ${data.agentName}` : null,
          `To'lov: ${PAY_LABEL[data.paymentMethod] ?? data.paymentMethod}`,
        ]
          .filter(Boolean)
          .join('   ·   '),
        right - left,
        8,
      ),
      left,
      8,
      regular,
      muted,
    );
    y -= 10;

    // Jadval sarlavhasi
    const head = () => {
      const yTop = y;
      page.drawRectangle({
        x: left,
        y: yTop - rowH * 1.6,
        width: right - left,
        height: rowH * 1.6,
        color: headFill,
      });
      hline(yTop);
      const ty = yTop - 9.5;
      const ty2 = yTop - 19;
      const cell = (s: string, i: number, yy: number) => {
        const safe = fonts.text(s);
        const w = bold.widthOfTextAtSize(safe, 8);
        const x0 = xs[i] ?? left;
        const x1 = xs[i + 1] ?? right;
        page.drawText(safe, { x: (x0 + x1 - w) / 2, y: yy, size: 8, font: bold, color: ink });
      };
      cell('№', 0, ty - 4);
      cell('Tovar nomi', 1, ty - 4);
      cell("O'lchov", 2, ty);
      cell('birligi', 2, ty2);
      cell('Soni', 3, ty - 4);
      cell('Narxi', 4, ty);
      cell("(so'm)", 4, ty2);
      cell('Jami summa', 5, ty);
      cell("(so'm)", 5, ty2);
      y = yTop - rowH * 1.6;
      vlines(yTop, y);
      hline(y);
    };
    head();

    data.lines.forEach((l, i) => {
      if (y - rowH < bottom + 110) {
        page = doc.addPage([W, H]);
        y = H - 40;
        head();
      }
      const yTop = y;
      y -= rowH;
      const by = y + 4.5;
      const put = (s: string, i2: number, align: 'l' | 'c' | 'r', font = regular) => {
        const x0 = xs[i2] ?? left;
        const x1 = xs[i2 + 1] ?? right;
        const safe = clip(s, x1 - x0 - 8, 9, font);
        const w = font.widthOfTextAtSize(safe, 9);
        const x = align === 'l' ? x0 + 4 : align === 'r' ? x1 - 4 - w : (x0 + x1 - w) / 2;
        page.drawText(safe, { x, y: by, size: 9, font, color: ink });
      };
      put(String(i + 1), 0, 'c');
      put(`${l.name} ${formatAmount(l.volumeMl, l.measureUnit)}`, 1, 'l');
      put(l.qtyLoose ? 'blok, dona' : 'blok', 2, 'c');
      put(qtyCell(l), 3, 'c', bold);
      put(formatMoney(l.unitPrice, false), 4, 'r');
      put(formatMoney(l.lineTotal, false), 5, 'r');
      vlines(yTop, y);
      hline(y, left, right, 0.4);
    });

    // JAMI qatori
    const sumRow = (name: string, qty: string, sum: string, strong: boolean) => {
      const yTop = y;
      y -= rowH;
      const by = y + 4.5;
      const font = strong ? bold : regular;
      const nameSafe = fonts.text(name);
      page.drawText(nameSafe, {
        x: (xs[3] ?? right) - 6 - font.widthOfTextAtSize(nameSafe, 9),
        y: by,
        size: 9,
        font,
        color: ink,
      });
      if (qty) {
        const q = fonts.text(qty);
        const x0 = xs[3] ?? left;
        const x1 = xs[4] ?? right;
        page.drawText(q, {
          x: (x0 + x1 - bold.widthOfTextAtSize(q, 9)) / 2,
          y: by,
          size: 9,
          font: bold,
          color: ink,
        });
      }
      const ss = fonts.text(sum);
      page.drawText(ss, {
        x: right - 4 - font.widthOfTextAtSize(ss, 9.5),
        y: by,
        size: 9.5,
        font,
        color: ink,
      });
      for (const x of [left, xs[3] ?? left, xs[4] ?? left, xs[5] ?? left, right]) {
        page.drawLine({ start: { x, y: yTop }, end: { x, y }, thickness: 0.6, color: grid });
      }
      hline(y);
    };
    sumRow(
      'JAMI:',
      loose > 0 ? `${String(packs)}+${String(loose)}d` : String(packs),
      formatMoney(data.subtotal, false),
      data.discount === 0,
    );
    if (data.discount > 0) {
      sumRow('Chegirma:', '', `-${formatMoney(data.discount, false)}`, false);
      sumRow("To'lanadi:", '', formatMoney(data.total, false), true);
    }
    if (data.comment) {
      y -= 13;
      text(clip(`Izoh: ${data.comment}`, right - left, 8.5), left, 8.5, regular, muted);
    }

    // Imzolar
    y = Math.min(y - 34, bottom + 44);
    const sign = (name: string, x: number) => {
      page.drawText(fonts.text(name), { x, y: y + 2, size: 9.5, font: bold, color: ink });
      const lx = x + bold.widthOfTextAtSize(fonts.text(name), 9.5) + 6;
      page.drawLine({ start: { x: lx, y }, end: { x: x + 250, y }, thickness: 0.6, color: ink });
      page.drawText(fonts.text('(imzo, F.I.Sh.)'), {
        x: lx + 40,
        y: y - 10,
        size: 7.5,
        font: regular,
        color: muted,
      });
    };
    sign('Topshirdi:', left);
    sign('Qabul qildi:', right - 250);
  };

  if (twoUp) {
    const page = doc.addPage([W, H]);
    drawCopy(page, H - 30, H / 2 + 6, 1);
    // Kesish chizig'i
    page.drawLine({
      start: { x: 18, y: H / 2 },
      end: { x: W - 18, y: H / 2 },
      thickness: 0.6,
      color: muted,
      dashArray: [4, 3],
    });
    drawCopy(page, H / 2 - 24, 12, 2);
  } else {
    drawCopy(doc.addPage([W, H]), H - 36, 24, 1);
    drawCopy(doc.addPage([W, H]), H - 36, 24, 2);
  }
  return doc.save();
}
