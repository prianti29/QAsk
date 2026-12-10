// STEP 1 of RAG: LOAD — turn each document into plain text or table rows.
//
// Two kinds of documents:
// - Free text (.md, .txt, .pdf, .docx, .pptx …): { source, file, text }, chunked later.
// - Tables (.csv, .tsv, each Excel sheet, a JSON list of objects): { source, file, records }
//   where each row is already one chunk. A test case should never be split in half or
//   merged with another test case, so rows skip the chunker.
// `file` is the uploaded file; `source` is what answers cite. They differ only for a
// workbook with several sheets: "plan.xlsx › Login", "plan.xlsx › Logout".
import fs from 'node:fs/promises';
import path from 'node:path';
import { extractText, getDocumentProxy } from 'unpdf';
import { unzipSync, strFromU8 } from 'fflate';
import * as XLSX from 'xlsx';

const TEXT = ['.md', '.markdown', '.txt', '.log', '.feature', '.yaml', '.yml', '.xml', '.ini', '.rst'];
const SHEETS = ['.xlsx', '.xlsm', '.xls', '.ods'];
const OFFICE = ['.docx', '.pptx', '.odt', '.odp'];
export const SUPPORTED = [...TEXT, '.csv', '.tsv', '.json', '.html', '.htm', '.pdf', ...SHEETS, ...OFFICE];

export const isSupported = (file) => SUPPORTED.includes(path.extname(file).toLowerCase());

export async function loadDocuments(docsDir) {
  const docs = [];
  for (const file of await fs.readdir(docsDir)) {
    if (!isSupported(file)) {
      console.log(`  skipped (unsupported type): ${file}`);
      continue;
    }
    for (const doc of await loadFile(file, await fs.readFile(path.join(docsDir, file)))) {
      docs.push(doc);
      console.log(`  loaded: ${doc.source} (${doc.records ? `${doc.records.length} rows` : `${doc.text.length} chars`})`);
    }
  }
  return docs;
}

// One file (its name and bytes) -> its documents. Throws for an unsupported type.
export async function loadFile(file, buffer) {
  const ext = path.extname(file).toLowerCase();
  const bytes = new Uint8Array(buffer);
  const utf8 = () => Buffer.from(bytes).toString('utf8').replace(/^\uFEFF/, '');
  const text = (t) => [{ source: file, file, text: t.trim() }];
  const table = (rows) => {
    const records = rowsToRecords(rows);
    return records ? [{ source: file, file, records }] : text(rows.map((r) => r.join(' ')).join('\n'));
  };

  if (ext === '.csv') return table(parseCsv(utf8()));
  if (ext === '.tsv') return table(parseCsv(utf8(), '\t'));
  if (TEXT.includes(ext)) return text(utf8());
  if (ext === '.html' || ext === '.htm') return text(htmlToText(utf8()));
  if (ext === '.json') return jsonDoc(file, utf8());
  if (ext === '.pdf') {
    const pdf = await getDocumentProxy(bytes);
    return text((await extractText(pdf, { mergePages: true })).text);
  }
  if (SHEETS.includes(ext)) return workbook(file, bytes);
  if (OFFICE.includes(ext)) return text(officeText(ext, bytes));
  throw new Error(`Unsupported file type "${ext || file}". Supported: ${SUPPORTED.join(' ')}`);
}

// ---- Tables -----------------------------------------------------------------
// Turn each CSV row into { key, text }:
//   key  = value of the first column (e.g. "TC_LF_012"), used in citations
//   text = "Column: value" lines, so the column names travel with the data
export function csvToRecords(csv) {
  return rowsToRecords(parseCsv(csv)) || [];
}

// Rows of cells -> records, or null when it isn't really a table (fewer than 2 columns).
// The header is the first row that is nearly as full as the fullest one, so a title row
// above it ("OpenCart test cases, v1.2") is skipped.
export function rowsToRecords(allRows) {
  const rows = allRows.map((r) => r.map((c) => String(c ?? '').trim())).filter((r) => r.some(Boolean));
  if (!rows.length) return null;
  const filled = (r) => r.filter(Boolean).length;
  const most = Math.max(...rows.slice(0, 20).map(filled));
  if (most < 2) return null;
  const start = rows.findIndex((r) => filled(r) >= most * 0.6);
  const headers = rows[start].map((h) => h.replace(/\s+/g, ' ').trim()); // "TEST\nID" -> "TEST ID"
  const body = rows.slice(start + 1);
  const key = keyColumn(headers, body);
  if (!headers[key]) headers[key] = 'ID'; // the ID column often has no header
  // The ID column goes first, as the layout expects; columns without a header are dropped
  const order = [key, ...headers.keys()].filter((c, i, all) => all.indexOf(c) === i && headers[c]);

  const seen = new Map();
  return body.map((cells, i) => {
    const lines = order
      .map((c) => [headers[c], cells[c] || ''])
      .filter(([, v]) => v) // skip empty cells
      .map(([h, v]) => `${h}: ${v}`);
    // Keys must be unique to cite a row: a repeated one becomes "1.1 (2)"
    let id = cells[key] || `row${start + i + 2}`;
    const n = (seen.get(id) || 0) + 1;
    seen.set(id, n);
    if (n > 1) id = `${id} (${n})`;
    return { key: id, text: lines.join('\n') };
  });
}

// Which column identifies a row: one named like an ID, else the first short column whose
// values are nearly all different. Sheets often start with a ✔ or blank column instead.
function keyColumn(headers, body) {
  const values = (c) => body.map((r) => r[c] || '').filter(Boolean);
  const looksLikeKey = (c, distinct = 0.9) => {
    const v = values(c);
    return v.length >= body.length * 0.7 && new Set(v).size >= v.length * distinct && v.every((x) => x.length <= 30 && !x.includes('\n'));
  };
  const columns = [...headers.keys()].slice(0, 6);
  const named = columns.find((c) => /\b(id|key|no|nr|#)\b|^s\.?l\.?$/i.test(headers[c]) && looksLikeKey(c, 0.5));
  return named ?? columns.find((c) => looksLikeKey(c)) ?? 0;
}

// Standard CSV (RFC 4180): quoted cells may hold commas and line breaks; "" is one ".
export function parseCsv(input, delimiter = ',') {
  const text = input.replace(/^\uFEFF/, ''); // drop the Excel byte-order mark
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell); cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Each sheet of a workbook is its own document; empty sheets are left out
function workbook(file, bytes) {
  const book = XLSX.read(bytes, { type: 'array', cellDates: true });
  const sheets = book.SheetNames
    .map((name) => [name, XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, raw: false, defval: '' })])
    .filter(([, rows]) => rows.some((r) => r.some((c) => String(c).trim())));
  return sheets.map(([name, rows]) => {
    const source = sheets.length > 1 ? `${file} › ${name}` : file;
    const records = rowsToRecords(rows);
    return records ? { source, file, records } : { source, file, text: rows.map((r) => r.join(' ').trim()).join('\n').trim() };
  });
}

// A JSON list of objects (an export from a test tool) is a table; anything else is text
function jsonDoc(file, raw) {
  let data;
  try { data = JSON.parse(raw); } catch { return [{ source: file, file, text: raw }]; }
  const list = Array.isArray(data) ? data : Object.values(data).find(Array.isArray);
  if (list?.length && list.every((x) => x && typeof x === 'object' && !Array.isArray(x))) {
    const headers = [...new Set(list.flatMap(Object.keys))];
    const cell = (v) => (v && typeof v === 'object' ? JSON.stringify(v) : v);
    const records = rowsToRecords([headers, ...list.map((o) => headers.map((h) => cell(o[h])))]);
    if (records) return [{ source: file, file, records }];
  }
  return [{ source: file, file, text: JSON.stringify(data, null, 2) }];
}

// ---- Text from markup -------------------------------------------------------
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
const tidy = (s) => decode(s).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

export function htmlToText(html) {
  return tidy(html
    .replace(/<(script|style|head|noscript)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/table)[^>]*>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, ''));
}

// Word, PowerPoint and OpenDocument files are zips of XML: read the text parts in order
export function officeText(ext, bytes) {
  const zip = unzipSync(bytes);
  const xml = (name) => (zip[name] ? strFromU8(zip[name]) : '');
  const strip = (s) => tidy(s.replace(/<[^>]+>/g, ''));
  if (ext === '.docx') {
    return strip(xml('word/document.xml')
      .replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n')
      .replace(/<\/w:tc>/g, ' | ').replace(/<\/w:p>/g, '\n'));
  }
  if (ext === '.pptx') {
    const slides = Object.keys(zip)
      .map((n) => n.match(/^ppt\/slides\/slide(\d+)\.xml$/)).filter(Boolean)
      .sort((a, b) => a[1] - b[1]);
    return slides.map(([name, n]) => `Slide ${n}\n${strip(xml(name).replace(/<\/a:p>/g, '\n'))}`).join('\n\n');
  }
  // .odt / .odp
  return strip(xml('content.xml')
    .replace(/<text:tab\/>/g, '\t').replace(/<text:line-break\/>/g, '\n')
    .replace(/<\/table:table-cell>/g, ' | ').replace(/<\/text:(p|h)>/g, '\n'));
}
