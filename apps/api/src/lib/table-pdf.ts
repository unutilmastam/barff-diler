/**
 * Jadvalli PDF hujjat (B17): akt-sverka, to'lov kvitansiyasi, Z-hisobot, moliya hisobotlari.
 * A4, sof JS (pdf-lib), DejaVu shrift — nakladnoy (invoice-pdf.ts) uslubida.
 */
import { embedPdfFonts } from './pdf-fonts';
import { logoBytes, tashkentDateTime } from './invoice-pdf';

export interface TableColumn {
  title: string;
  /** Nisbiy kenglik. */
  width: number;
  align?: 'left' | 'right';
}

export interface TableDoc {
  title: string;
  /** Sarlavha ostidagi kulrang satr (davr va h.k.). */
  subtitle?: string;
  /** "Kalit: qiymat" maydonlar. */
  fields?: readonly (readonly [string, string])[];
  columns: readonly TableColumn[];
  rows: readonly (readonly string[])[];
  /** Jadval ostidagi qalin satr (jami). */
  totals?: readonly string[];
  /** Jadvaldan keyingi izoh satrlari. */
  notes?: readonly string[];
  /** Imzo chiziqlari (1–2 ta). */
  signatures?: readonly string[];
  company?: string;
  createdAt?: Date;
}

export async function renderTablePdf(data: TableDoc): Promise<Uint8Array> {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle(data.title);
  doc.setProducer('BARFF Diler');
  const fonts = await embedPdfFonts(doc);
  const { regular, bold } = fonts;
  const ink = rgb(0.07, 0.11, 0.09);
  const muted = rgb(0.42, 0.46, 0.44);
  const rule = rgb(0.8, 0.82, 0.81);
  const band = rgb(0.95, 0.96, 0.95);
  const logoRaw = await logoBytes();
  const logo = logoRaw ? await doc.embedPng(logoRaw) : null;

  const W = 595;
  const H = 842;
  const left = 36;
  const right = W - 36;
  let page = doc.addPage([W, H]);
  let y = H - 44;

  const text = (s: string, x: number, size: number, font = regular, color = ink) => {
    page.drawText(fonts.text(s), { x, y, size, font, color });
  };
  const clip = (s: string, width: number, size: number, font = regular) => {
    const full = fonts.text(s);
    if (font.widthOfTextAtSize(full, size) <= width) return full;
    let out = full;
    while (out.length > 1 && font.widthOfTextAtSize(`${out}...`, size) > width)
      out = out.slice(0, -1);
    return `${out}...`;
  };
  const hr = (thickness = 0.6) => {
    page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness, color: rule });
  };

  if (logo) {
    const w = 44;
    page.drawImage(logo, { x: left, y: y - 34, width: w, height: w * (logo.height / logo.width) });
  }
  const tx = logo ? left + 56 : left;
  text(data.title, tx, 15, bold);
  y -= 15;
  if (data.subtitle) text(data.subtitle, tx, 9.5, regular, muted);
  const stamp = `${data.company ?? 'BARFF'} · ${tashkentDateTime(data.createdAt ?? new Date())}`;
  const stampSafe = fonts.text(stamp);
  page.drawText(stampSafe, {
    x: right - regular.widthOfTextAtSize(stampSafe, 8.5),
    y: H - 44,
    size: 8.5,
    font: regular,
    color: muted,
  });
  y -= 26;
  hr();

  for (const [k, v] of data.fields ?? []) {
    y -= 14;
    text(k, left, 9, regular, muted);
    text(clip(v, right - left - 120, 10), left + 120, 10);
  }
  if (data.fields?.length) y -= 10;

  const totalW = data.columns.reduce((a, c) => a + c.width, 0);
  const xs: number[] = [];
  let acc = left;
  for (const c of data.columns) {
    xs.push(acc);
    acc += ((right - left) * c.width) / totalW;
  }
  const cell = (s: string, i: number, size: number, font = regular, color = ink) => {
    const col = data.columns[i];
    if (!col) return;
    const x0 = xs[i] ?? left;
    const w = ((right - left) * col.width) / totalW - 6;
    const v = clip(s, w, size, font);
    const x = col.align === 'right' ? x0 + w - font.widthOfTextAtSize(v, size) : x0 + 2;
    page.drawText(v, { x, y, size, font, color });
  };
  const head = () => {
    y -= 6;
    page.drawRectangle({ x: left, y: y - 14, width: right - left, height: 18, color: band });
    y -= 9;
    data.columns.forEach((c, i) => {
      cell(c.title, i, 8.5, bold, muted);
    });
    y -= 9;
  };
  head();
  for (const row of data.rows) {
    if (y < 90) {
      page = doc.addPage([W, H]);
      y = H - 44;
      head();
    }
    y -= 15;
    row.forEach((v, i) => {
      cell(v, i, 9);
    });
    y -= 5;
    page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 0.3, color: rule });
  }
  if (data.rows.length === 0) {
    y -= 16;
    text('Yozuvlar yo‘q', left + 2, 9, regular, muted);
  }
  if (data.totals) {
    if (y < 90) {
      page = doc.addPage([W, H]);
      y = H - 44;
    }
    y -= 16;
    data.totals.forEach((v, i) => {
      cell(v, i, 9.5, bold);
    });
    y -= 5;
    hr(0.8);
  }
  for (const n of data.notes ?? []) {
    y -= 15;
    if (y < 60) {
      page = doc.addPage([W, H]);
      y = H - 44;
    }
    text(clip(n, right - left, 9.5), left, 9.5);
  }
  if (data.signatures?.length) {
    y = Math.min(y - 50, 110);
    if (y < 40) {
      page = doc.addPage([W, H]);
      y = H - 120;
    }
    data.signatures.slice(0, 2).forEach((label, i) => {
      const x = i === 0 ? left : right - 210;
      page.drawLine({ start: { x, y }, end: { x: x + 210, y }, thickness: 0.6, color: ink });
      page.drawText(fonts.text(label), { x, y: y - 12, size: 8.5, font: regular, color: muted });
    });
  }
  return doc.save();
}
