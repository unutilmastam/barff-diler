/**
 * Obuna to'lovi kvitansiyasi (docs/09 §6) — A5, sof JS (pdf-lib, native modul yo'q).
 * Standart Helvetica shrifti faqat lotin (WinAnsi) — matn shunga moslab tozalanadi.
 * ITcoDe.Uz rekvizitlari hali berilmagan — MOCK (SAVOLLAR #49).
 */
import { VENDOR_CONTACT, formatMoney } from '@barff/shared';

export interface ReceiptData {
  number: string;
  paidAt: Date;
  clientName: string;
  plan: string;
  months: number;
  periodFrom: string;
  periodTo: string;
  amount: number;
  method: string;
  note: string | null;
}

const METHOD_LABEL: Record<string, string> = {
  CASH: 'Naqd',
  TRANSFER: "Bank o'tkazmasi",
  CLICK: 'Click',
  PAYME: 'Payme',
  OTHER: 'Boshqa',
};

/** WinAnsi'da yo'q belgilar: o'zbek apostroflari → ', qolganlari → ?. */
export function pdfSafe(text: string): string {
  return text
    .replace(/[ʻʼ‘’`´]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/[^\x20-\x7e\xa1-\xff]/g, '?');
}

const dmy = (iso: string) => iso.split('-').reverse().join('.');

function tashkentDmy(d: Date): string {
  const t = new Date(d.getTime() + 5 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(t.getUTCDate())}.${pad(t.getUTCMonth() + 1)}.${t.getUTCFullYear()}`;
}

export async function renderReceiptPdf(data: ReceiptData): Promise<Uint8Array> {
  // Og'ir kutubxona — faqat kvitansiya so'ralganda yuklanadi.
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle(pdfSafe(`Kvitansiya ${data.number}`));
  doc.setAuthor(VENDOR_CONTACT.name);
  doc.setProducer('BARFF Diler');
  const page = doc.addPage([420, 595]); // A5
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.07, 0.11, 0.09);
  const muted = rgb(0.42, 0.46, 0.44);
  const line = rgb(0.85, 0.87, 0.86);

  let y = 545;
  const left = 36;
  const right = 384;
  const text = (s: string, x: number, size: number, font = regular, color = ink) => {
    page.drawText(pdfSafe(s), { x, y, size, font, color });
  };
  const rightText = (s: string, size: number, font = regular, color = ink) => {
    const safe = pdfSafe(s);
    page.drawText(safe, { x: right - font.widthOfTextAtSize(safe, size), y, size, font, color });
  };
  const rule = () => {
    page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 0.6, color: line });
  };

  text(VENDOR_CONTACT.brand, left, 9, bold, muted);
  rightText(`No ${data.number}`, 9, regular, muted);
  y -= 26;
  text("KVITANSIYA - to'lov tasdig'i", left, 16, bold);
  y -= 16;
  text('Oylik obuna (litsenziya) uchun', left, 10, regular, muted);
  y -= 22;
  rule();
  y -= 22;

  const rows: [string, string][] = [
    ["To'lov sanasi", tashkentDmy(data.paidAt)],
    ['Mijoz', data.clientName],
    ['Tarif', data.plan],
    ['Davr', `${dmy(data.periodFrom)} - ${dmy(data.periodTo)}`],
    ['Oylar soni', String(data.months)],
    ["To'lov usuli", METHOD_LABEL[data.method] ?? data.method],
  ];
  if (data.note) rows.push(['Izoh', data.note.slice(0, 60)]);
  for (const [label, value] of rows) {
    text(label, left, 10, regular, muted);
    rightText(value, 10);
    y -= 20;
  }
  y -= 4;
  rule();
  y -= 26;
  text('Jami', left, 12, bold);
  rightText(formatMoney(data.amount), 14, bold);
  y -= 40;

  text('Yetkazib beruvchi', left, 9, bold, muted);
  y -= 14;
  text(`${VENDOR_CONTACT.name} (${VENDOR_CONTACT.brand})`, left, 10);
  y -= 14;
  text(`Tel: +998 91 711 19 11 · Telegram: @${VENDOR_CONTACT.telegram}`, left, 10);
  y -= 14;
  text("Rekvizitlar: MOCK - shartnoma bo'yicha to'ldiriladi", left, 9, regular, muted);

  y = 48;
  rule();
  y -= 16;
  text('Fiskal chek emas. Elektron hujjat - imzo talab qilinmaydi.', left, 8, regular, muted);
  rightText('SMY', 8, bold, rgb(0.75, 0.77, 0.76));

  return doc.save();
}
