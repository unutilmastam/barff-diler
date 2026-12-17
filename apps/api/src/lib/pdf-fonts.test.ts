import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { renderInvoicePdf } from './invoice-pdf';
import { embedPdfFonts, latinOnly } from './pdf-fonts';
import { renderReceiptPdf } from './receipt-pdf';

/** PDF dagi barcha shriftlar nomi (obyekt oqimlari siqilgan — matn qidirib bo'lmaydi). */
async function fontNames(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes);
  const names: string[] = [];
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict)) continue;
    if (obj.get(PDFName.of('Type'))?.toString() !== '/Font') continue;
    const base = obj.get(PDFName.of('BaseFont'));
    if (base) names.push(base.toString());
  }
  return names;
}

describe('PDF shriftlari (kirill)', () => {
  it('DejaVu: rus va o‘zbek kirill harflari o‘zgarmaydi', async () => {
    const doc = await PDFDocument.create();
    const fonts = await embedPdfFonts(doc);
    expect(fonts.unicode).toBe(true);
    const ru = 'Магазин «Ёлка», ул. Навои 5 — Щ ъ ы э ю я';
    expect(fonts.text(ru)).toBe('Магазин "Ёлка", ул. Навои 5 — Щ ъ ы э ю я');
    expect(fonts.text('Ўзбекистон, Қўқон, Ғишт, Ҳовли')).toBe('Ўзбекистон, Қўқон, Ғишт, Ҳовли');
    expect(fonts.text('Bog‘ishamol ko‘chasi')).toBe("Bog'ishamol ko'chasi");
    // Shriftda yo'q belgi (xitoy iyeroglifi) — '?'
    expect(fonts.text('a中b')).toBe('a?b');
    expect(fonts.regular.widthOfTextAtSize(fonts.text('Ўқ'), 10)).toBeGreaterThan(0);
  });

  it('zaxira (Helvetica): faqat lotin', () => {
    expect(latinOnly('Магазин – Olma')).toBe('??????? - Olma');
  });

  it('nakladnoy: kirill nomlar bilan PDF, DejaVu joylangan (Type0, subset)', async () => {
    const pdf = await renderInvoicePdf({
      number: 'BRF-261209-0001',
      createdAt: new Date('2026-12-09T05:00:00Z'),
      requisites: {
        name: 'MOCK ООО «BARFF»',
        inn: '000000000',
        address: 'MOCK Тошкент ш.',
        phone: '',
        bank: 'MOCK банк',
        account: '0000',
        mfo: '00000',
      },
      shopName: 'MOCK Магазин «Барака»',
      ownerName: 'MOCK Ғайрат Қодиров',
      ownerPhone: '+998901234567',
      address: 'MOCK Денов, Амир Темур кўчаси, 11-уй',
      agentName: 'MOCK Бобур',
      deliveryDate: '2026-12-10',
      deliverySlot: '09:00-13:00',
      paymentMethod: 'CASH',
      comment: 'Дарвоза орқа томонда',
      lines: [
        {
          name: 'MOCK Гранатовый сок',
          volumeMl: 1000,
          measureUnit: 'ml',
          packSize: 12,
          qtyPacks: 5,
          unitPrice: 250_000,
          lineTotal: 1_250_000,
        },
      ],
      subtotal: 1_250_000,
      discount: 0,
      total: 1_250_000,
    });
    expect(Buffer.from(pdf.subarray(0, 4)).toString()).toBe('%PDF');
    const names = await fontNames(pdf);
    expect(names.some((n) => /^\/DejaVuSans-\d+$/.test(n))).toBe(true);
    expect(names.some((n) => /^\/DejaVuSans-Bold-\d+$/.test(n))).toBe(true);
    expect(names.some((n) => n.includes('Helvetica'))).toBe(false);
    expect(pdf.length).toBeLessThan(200_000);
    // B86: bitta nusxa — bitta varaq (oldin bir varaqda 2 nusxa edi).
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);
  });

  it('kvitansiya: kirill mijoz nomi bilan', async () => {
    const pdf = await renderReceiptPdf({
      number: 'KV-0001',
      paidAt: new Date('2026-12-09T05:00:00Z'),
      clientName: 'MOCK ООО «Барфф»',
      plan: 'Стандарт',
      months: 1,
      periodFrom: '2026-12-09',
      periodTo: '2027-01-08',
      amount: 500_000,
      method: 'CASH',
      note: 'Тўлов олинди',
    });
    const names = await fontNames(pdf);
    expect(names.some((n) => /^\/DejaVuSans-\d+$/.test(n))).toBe(true);
    expect(names.some((n) => n.includes('Helvetica'))).toBe(false);
  });
});
