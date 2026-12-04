// Tests for public/table-export.js: the CSV / Excel text made from an answer table.
import { describe, it, expect } from 'vitest';
import '../../public/table-export.js';

const { toCsv, toTsv, toXlsx, crc32, columnName, exportFileName } = globalThis.TableExport;

describe('toCsv', () => {
  it('joins cells with commas and rows with CRLF', () => {
    expect(toCsv([['ID', 'Result'], ['TC_1', 'Pass']])).toBe('ID,Result\r\nTC_1,Pass');
  });

  it('quotes cells with commas, quotes or line breaks', () => {
    expect(toCsv([['1. Open, then click', 'Shows "Thank you"', 'a\nb']]))
      .toBe('"1. Open, then click","Shows ""Thank you""","a\nb"');
  });

  it('keeps empty cells in place', () => {
    expect(toCsv([['a', '', 'c']])).toBe('a,,c');
  });
});

describe('toTsv', () => {
  it('separates cells with tabs and leaves commas alone', () => {
    expect(toTsv([['ID', 'Steps'], ['TC_1', 'Open, then click']])).toBe('ID\tSteps\r\nTC_1\tOpen, then click');
  });

  it('quotes cells with tabs or line breaks so Excel keeps them in one cell', () => {
    expect(toTsv([['a\tb', '1. x\n2. y']])).toBe('"a\tb"\t"1. x\n2. y"');
  });
});

describe('exportFileName', () => {
  it('names the file by date and time', () => {
    expect(exportFileName('csv', new Date(2026, 11, 4, 9, 5))).toBe('answer-table-2026-12-04-0905.csv');
    expect(exportFileName('xlsx', new Date(2026, 11, 4, 9, 5))).toBe('answer-table-2026-12-04-0905.xlsx');
  });
});

// Read the files back out of a stored (uncompressed) zip, using its central directory
function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const files = {};
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < view.getUint16(end + 10, true); i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    const local = view.getUint32(at + 42, true);
    const start = local + 30 + view.getUint16(local + 26, true);
    const data = bytes.subarray(start, start + size);
    expect(crc32(data)).toBe(view.getUint32(at + 16, true));
    files[name] = new TextDecoder().decode(data);
    at += 46 + nameLen;
  }
  return files;
}

describe('toXlsx', () => {
  const rows = [['ID', 'Steps'], ['TC_1', '1. Open <login>\n2. Click "Login" & wait'], ['TC_2', '']];
  const files = unzip(toXlsx(rows));

  it('crc32 matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('names columns like Excel', () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });

  it('contains the parts Excel needs', () => {
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels',
      'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml',
    ]);
  });

  it('puts every cell in the sheet, escaped, with line breaks kept', () => {
    const sheet = files['xl/worksheets/sheet1.xml'];
    expect(sheet).toContain('<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">ID</t>');
    expect(sheet).toContain('<c r="B2" t="inlineStr" s="2"><is><t xml:space="preserve">1. Open &lt;login&gt;\n2. Click &quot;Login&quot; &amp; wait</t>');
    expect(sheet).toContain('<c r="B3" t="inlineStr" s="2"><is><t xml:space="preserve"></t>');
    expect(sheet).toContain('state="frozen"'); // header row stays visible
  });

  it('drops control characters that would make the XML invalid', () => {
    const sheet = unzip(toXlsx([['a\u0001b']]))['xl/worksheets/sheet1.xml'];
    expect(sheet).toContain('>ab</t>');
  });
});
