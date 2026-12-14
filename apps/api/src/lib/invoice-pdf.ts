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

const dmy = (iso: string) => iso.split('-').reverse().join('.');

export async function renderInvoicePdf(data: InvoiceData): Promise<Uint8Array> {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle(`Nakladnoy ${data.number}`);
  doc.setAuthor(data.requisites.name);
  doc.setProducer('BARFF Diler');
  const fonts = await embedPdfFonts(doc);
  const { regular, bold } = fonts;
  const ink = rgb(0.07, 0.11, 0.09);
  const muted = rgb(0.42, 0.46, 0.44);
  const rule = rgb(0.8, 0.82, 0.81);
  const logoRaw = await logoBytes();
  const logo = logoRaw ? await doc.embedPng(logoRaw) : null;

  const W = 595;
  const H = 842;
  const left = 40;
  const right = W - 40;
  let page = doc.addPage([W, H]);
  let y = H - 48;

  const text = (s: string, x: number, size: number, font = regular, color = ink) => {
    page.drawText(fonts.text(s), { x, y, size, font, color });
  };
  const rightText = (s: string, xr: number, size: number, font = regular, color = ink) => {
    const safe = fonts.text(s);
    page.drawText(safe, { x: xr - font.widthOfTextAtSize(safe, size), y, size, font, color });
  };
  const clip = (s: string, width: number, size: number, font = regular) => {
    const full = fonts.text(s);
    if (font.widthOfTextAtSize(full, size) <= width) return full;
    let out = full;
    while (out.length > 1 && font.widthOfTextAtSize(`${out}...`, size) > width)
      out = out.slice(0, -1);
    return `${out}...`;
  };
  const hr = () => {
    page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 0.6, color: rule });
  };

  // Sarlavha: logo + rekvizitlar
  if (logo) {
    page.drawImage(logo, {
      x: left,
      y: y - 52,
      width: 56,
      height: 56 * (logo.height / logo.width),
    });
  }
  const rq = data.requisites;
  const rx = left + 70;
  text(rq.name, rx, 12, bold);
  y -= 14;
  text(`INN ${rq.inn}  |  ${rq.address}`, rx, 8.5, regular, muted);
  y -= 11;
  text(`${rq.bank}, MFO ${rq.mfo}, h/r ${rq.account}`, rx, 8.5, regular, muted);
  if (rq.phone) {
    y -= 11;
    text(`Tel: ${rq.phone}`, rx, 8.5, regular, muted);
  }
  y = H - 120;
  text(`NAKLADNOY No ${data.number}`, left, 16, bold);
  rightText(tashkentDateTime(data.createdAt), right, 9, regular, muted);
  y -= 10;
  hr();

  // Oluvchi
  const field = (label: string, value: string) => {
    y -= 15;
    text(label, left, 9, regular, muted);
    text(value, left + 110, 10, regular);
  };
  field('Oluvchi', `${data.shopName} (${data.ownerName})`);
  field('Telefon', formatUzPhone(data.ownerPhone));
  field('Manzil', clip(data.address, right - left - 110, 10));
  if (data.agentName) field('Agent', data.agentName);
  field('Yetkazish', `${dmy(data.deliveryDate)}, ${data.deliverySlot.replace('-', ' - ')}`);
  field("To'lov", PAY_LABEL[data.paymentMethod] ?? data.paymentMethod);
  y -= 14;
  hr();

  // Jadval
  const cols = { no: left, name: left + 22, pack: 330, qty: 395, price: 475, sum: right };
  const head = () => {
    y -= 16;
    text('No', cols.no, 9, bold, muted);
    text('Mahsulot', cols.name, 9, bold, muted);
    rightText('Blokda', cols.pack + 30, 9, bold, muted);
    rightText('Blok', cols.qty + 20, 9, bold, muted);
    rightText('Narx', cols.price + 20, 9, bold, muted);
    rightText('Summa', cols.sum, 9, bold, muted);
    y -= 6;
    hr();
  };
  head();
  data.lines.forEach((l, i) => {
    if (y < 150) {
      page = doc.addPage([W, H]);
      y = H - 48;
      head();
    }
    y -= 17;
    text(String(i + 1), cols.no, 10);
    text(
      clip(`${l.name} ${formatAmount(l.volumeMl, l.measureUnit)}`, cols.pack - cols.name - 30, 10),
      cols.name,
      10,
    );
    rightText(`${String(l.packSize)} dona`, cols.pack + 30, 10, regular, muted);
    rightText(qtyCell(l), cols.qty + 20, 10, bold);
    rightText(formatMoney(l.unitPrice, false), cols.price + 20, 10);
    rightText(formatMoney(l.lineTotal, false), cols.sum, 10);
    y -= 5;
    page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 0.3, color: rule });
  });

  const packs = data.lines.reduce((a, l) => a + l.qtyPacks, 0);
  const loose = data.lines.reduce((a, l) => a + (l.qtyLoose ?? 0), 0);
  y -= 18;
  text(
    `Jami: ${String(data.lines.length)} xil, ${String(packs)} blok${loose > 0 ? ` + ${String(loose)} dona` : ''}`,
    left,
    10,
    regular,
    muted,
  );
  if (data.discount > 0) {
    rightText(`Chegirma: ${formatMoney(data.discount)}`, right, 10, regular, muted);
    y -= 16;
  }
  rightText(`JAMI: ${formatMoney(data.total)}`, right, 13, bold);
  if (data.comment) {
    y -= 22;
    text(clip(`Izoh: ${data.comment}`, right - left, 9), left, 9, regular, muted);
  }

  // Imzolar
  y = Math.min(y - 50, 110);
  const sign = (label: string, x: number) => {
    page.drawLine({ start: { x, y }, end: { x: x + 200, y }, thickness: 0.6, color: ink });
    page.drawText(fonts.text(label), { x, y: y - 12, size: 8.5, font: regular, color: muted });
  };
  sign('Topshirdi (ombor): F.I.Sh., imzo', left);
  sign('Qabul qildi (magazin): F.I.Sh., imzo', right - 200);

  return doc.save();
}
