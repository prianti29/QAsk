// Every supported kind of file becomes text or table rows. The files are built here, in memory.
import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import * as XLSX from 'xlsx';
import { loadFile, isSupported, htmlToText } from '../../src/loaders.js';
import { toChunks } from '../../src/indexer.js';
import { cleanName, UploadError } from '../../src/uploads.js';

const zip = (files) => Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));

function workbook(sheets) {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
}

describe('Excel', () => {
  const book = workbook({
    Login: [['OpenCart login tests'], [], ['Test Case ID', 'Title', 'Result'], ['TC_01', 'Valid login', 'Pass'], ['TC_02', 'Wrong password', 'Fail']],
    Notes: [['Written by the QA team']],
    Empty: [],
  });

  it('makes one document per sheet, skips empty sheets and the title row', async () => {
    const docs = await loadFile('plan.xlsx', book);
    expect(docs.map((d) => d.source)).toEqual(['plan.xlsx › Login', 'plan.xlsx › Notes']);
    expect(docs[0].records).toEqual([
      { key: 'TC_01', text: 'Test Case ID: TC_01\nTitle: Valid login\nResult: Pass' },
      { key: 'TC_02', text: 'Test Case ID: TC_02\nTitle: Wrong password\nResult: Fail' },
    ]);
    expect(docs[1].text).toBe('Written by the QA team');
  });

  it('a one-sheet workbook is cited by its file name', async () => {
    const docs = await loadFile('login.xlsx', workbook({ Sheet1: [['ID', 'Title'], ['L-1', 'Valid login']] }));
    expect(docs[0].source).toBe('login.xlsx');
  });

  it('sheet rows become table chunks that remember their file', async () => {
    const chunks = toChunks(await loadFile('plan.xlsx', book));
    expect(chunks[0]).toMatchObject({ id: 'plan.xlsx › Login#TC_01', source: 'plan.xlsx › Login', file: 'plan.xlsx', table: true });
  });
});

describe('Word, PowerPoint and OpenDocument', () => {
  it('reads a .docx with its paragraphs and table cells', async () => {
    const xml = '<w:document><w:body><w:p><w:r><w:t>Login test plan</w:t></w:r></w:p>'
      + '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>TC_01</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Valid &amp; quick</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
      + '</w:body></w:document>';
    const [doc] = await loadFile('plan.docx', zip({ 'word/document.xml': xml }));
    expect(doc.text).toContain('Login test plan');
    expect(doc.text).toMatch(/TC_01\s*\n?\s*\|\s*Valid & quick/);
  });

  it('reads the slides of a .pptx in order', async () => {
    const slide = (t) => `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`;
    const [doc] = await loadFile('deck.pptx', zip({ 'ppt/slides/slide10.xml': slide('Ten'), 'ppt/slides/slide2.xml': slide('Two') }));
    expect(doc.text).toBe('Slide 2\nTwo\n\nSlide 10\nTen');
  });

  it('reads an .odt', async () => {
    const [doc] = await loadFile('notes.odt', zip({ 'content.xml': '<office:text><text:h>Scope</text:h><text:p>Login only</text:p></office:text>' }));
    expect(doc.text).toBe('Scope\nLogin only');
  });
});

describe('text formats', () => {
  it('a JSON list of objects is a table', async () => {
    const json = JSON.stringify({ cases: [{ id: 'C1', title: 'Valid login', tags: ['smoke'] }, { id: 'C2', title: 'Locked out' }] });
    const [doc] = await loadFile('export.json', Buffer.from(json));
    expect(doc.records[0]).toEqual({ key: 'C1', text: 'id: C1\ntitle: Valid login\ntags: ["smoke"]' });
  });

  it('other JSON is text', async () => {
    const [doc] = await loadFile('config.json', Buffer.from('{"browser":"chrome"}'));
    expect(doc.text).toContain('"browser": "chrome"');
  });

  it('a TSV is a table', async () => {
    const [doc] = await loadFile('cases.tsv', Buffer.from('ID\tTitle\nT1\tValid login'));
    expect(doc.records[0].text).toBe('ID: T1\nTitle: Valid login');
  });

  it('HTML keeps the text, not the tags or scripts', () => {
    expect(htmlToText('<style>p{}</style><h1>Bug 12</h1><p>Crash on &quot;Save&quot;</p><script>x()</script>')).toBe('Bug 12\nCrash on "Save"');
  });

  it('Gherkin and other text files are read as they are', async () => {
    const [doc] = await loadFile('login.feature', Buffer.from('Feature: Login\n  Scenario: Valid login'));
    expect(doc.text).toBe('Feature: Login\n  Scenario: Valid login');
  });

  it('knows what it can read', () => {
    expect(['a.xlsx', 'b.DOCX', 'c.pptx', 'd.pdf', 'e.feature'].every(isSupported)).toBe(true);
    expect(isSupported('photo.png')).toBe(false);
  });
});

describe('upload file names', () => {
  it('keeps only a plain file name', () => {
    expect(cleanName(String.raw`C:\Users\me\Login tests (v2).xlsx`)).toBe('Login tests (v2).xlsx');
    expect(cleanName('../../etc/cases.csv')).toBe('cases.csv');
  });
  it('refuses hidden files and unsupported types', () => {
    expect(() => cleanName('.env')).toThrow(UploadError);
    expect(() => cleanName('virus.exe')).toThrow(/not a supported file type/);
  });
});

describe('which column is the ID', () => {
  it('skips a ✔ column and uses the short unique one, even with no header', async () => {
    const book = workbook({ Seller: [
      ['', '', 'Module', 'Test Case', 'Test Result'],
      ['✔', '1.1', 'Get current seller', 'With a seller token', 'Pass'],
      ['✔', '1.2', 'Get current seller', 'With an invalid token', 'Fail'],
      ['✔', '2.1', 'Update current seller', 'Change the first name', 'Pass'],
    ] });
    const [doc] = await loadFile('api.xlsx', book);
    expect(doc.records.map((r) => r.key)).toEqual(['1.1', '1.2', '2.1']);
    expect(doc.records[0].text).toBe('ID: 1.1\nModule: Get current seller\nTest Case: With a seller token\nTest Result: Pass');
  });

  it('uses a column named like an ID, with line breaks in the header joined', async () => {
    const [doc] = await loadFile('api.csv', Buffer.from('Done,"TEST\nID",Title\nyes,A-1,One\nyes,A-2,Two'));
    expect(doc.records[0]).toEqual({ key: 'A-1', text: 'TEST ID: A-1\nDone: yes\nTitle: One' });
  });

  it('makes repeated IDs unique', async () => {
    const [doc] = await loadFile('dup.csv', Buffer.from('ID,Title\nT1,One\nT1,Two\nT2,Three'));
    expect(doc.records.map((r) => r.key)).toEqual(['T1', 'T1 (2)', 'T2']);
  });
});
