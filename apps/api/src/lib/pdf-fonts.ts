/**
 * PDF shriftlari (nakladnoy, kvitansiya): DejaVu Sans — lotin + kirill (rus va o'zbek kirill:
 * ў қ ғ ҳ), sof JS (`@pdf-lib/fontkit`), faqat ishlatilgan harflar joylanadi (subset).
 * Shrift fayli topilmasa — standart Helvetica (faqat lotin, boshqasi `?`).
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PDFDocument, PDFFont } from 'pdf-lib';

export interface PdfFonts {
  regular: PDFFont;
  bold: PDFFont;
  /** Matnni shriftda bor belgilarga moslaydi (yo'q belgi — `?`). */
  text: (s: string) => string;
  /** true — DejaVu (kirill bor), false — Helvetica zaxirasi. */
  unicode: boolean;
}

const FILES = { regular: 'DejaVuSans.ttf', bold: 'DejaVuSans-Bold.ttf' } as const;

function fontPath(file: string): string | undefined {
  const here = dirname(fileURLToPath(import.meta.url));
  // bundle: dist/server.js → dist/fonts; manba: apps/api/src/lib → repo/assets/fonts
  return [join(here, 'fonts', file), resolve(here, '../../../../assets/fonts', file)].find((p) =>
    existsSync(p),
  );
}

let cache: { regular: Uint8Array; bold: Uint8Array } | null | undefined;
async function fontBytes(): Promise<{ regular: Uint8Array; bold: Uint8Array } | null> {
  if (cache !== undefined) return cache;
  const r = fontPath(FILES.regular);
  const b = fontPath(FILES.bold);
  cache =
    r && b
      ? { regular: new Uint8Array(await readFile(r)), bold: new Uint8Array(await readFile(b)) }
      : null;
  return cache;
}

/** Tipografik belgilarni oddiylariga (har ikkala shriftda bor). */
function normalize(s: string): string {
  return s
    .replace(/[ʻʼ‘’`´]/g, "'")
    .replace(/[“”«»„]/g, '"')
    .replace(/[\u00a0\u202f]/g, ' ');
}

/** Helvetica (WinAnsi) uchun: lotin-1 dan tashqari belgi — `?`. */
export function latinOnly(s: string): string {
  return normalize(s)
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7e\xa1-\xff]/g, '?');
}

export async function embedPdfFonts(doc: PDFDocument): Promise<PdfFonts> {
  const bytes = await fontBytes();
  if (!bytes) {
    const { StandardFonts } = await import('pdf-lib');
    return {
      regular: await doc.embedFont(StandardFonts.Helvetica),
      bold: await doc.embedFont(StandardFonts.HelveticaBold),
      text: latinOnly,
      unicode: false,
    };
  }
  const { default: fontkit } = await import('@pdf-lib/fontkit');
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(bytes.regular, { subset: true });
  const bold = await doc.embedFont(bytes.bold, { subset: true });
  const known = new Set(regular.getCharacterSet());
  const boldKnown = new Set(bold.getCharacterSet());
  return {
    regular,
    bold,
    text: (s) =>
      Array.from(normalize(s), (ch) => {
        const cp = ch.codePointAt(0) ?? 0;
        return known.has(cp) && boldKnown.has(cp) ? ch : '?';
      }).join(''),
    unicode: true,
  };
}
