import { describe, expect, it } from 'vitest';
import { renderXlsx, zip } from './xlsx';
import { readXlsx, XlsxReadError } from './xlsx-read';

describe('readXlsx', () => {
  it('o‘z yozuvchimiz bilan aylanma: sarlavha, matn, son, maxsus belgilar', () => {
    const buf = renderXlsx({
      name: 'Mahsulotlar',
      preface: ['MOCK izoh'],
      header: ['Kod', 'Nomi', 'Narx'],
      rows: [
        ['A-1', 'Olma <sharbati> & "zo‘r"', 120000],
        ['B-2', null, 0],
      ],
    });
    const rows = readXlsx(buf);
    expect(rows[0]).toEqual(['MOCK izoh']);
    expect(rows[1]).toEqual([]);
    expect(rows[2]).toEqual(['Kod', 'Nomi', 'Narx']);
    expect(rows[3]).toEqual(['A-1', 'Olma <sharbati> & "zo‘r"', '120000']);
    expect(rows[4]).toEqual(['B-2', '', '0']);
  });

  it('Excel uslubi: sharedStrings, rich text, bo‘sh kataklar, mantiqiy qiymat', () => {
    const sheet = `<?xml version="1.0"?><worksheet><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>
      <row r="3"><c r="B3"><v>12.5</v></c><c r="C3" t="b"><v>1</v></c><c r="D3" t="str"><f>A1</f><v>x&#10;y</v></c></row>
    </sheetData></worksheet>`;
    const strings = `<sst><si><t>Nomi</t></si><si><r><t>Qalin</t></r><r><t xml:space="preserve"> qism</t></r></si></sst>`;
    const buf = zip([
      { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheet) },
      { name: 'xl/sharedStrings.xml', data: Buffer.from(strings) },
    ]);
    expect(readXlsx(buf)).toEqual([['Nomi', '', 'Qalin qism'], [], ['', '12.5', 'TRUE', 'x\ny']]);
  });

  it('XLSX bo‘lmagan fayl — tushunarli xato', () => {
    expect(() => readXlsx(Buffer.from('a,b,c\n1,2,3'))).toThrow(XlsxReadError);
    expect(() => readXlsx(zip([{ name: 'x.txt', data: Buffer.from('x') }]))).toThrow(
      /varaq topilmadi/,
    );
  });
});
