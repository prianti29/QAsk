// STEP 1 of RAG: LOAD — read every document in /docs as plain text.
//
// Two kinds of documents:
// - Free text (.md, .txt, .pdf): returned as { source, text } and chunked later.
// - Tables (.csv): returned as { source, records } where each row is already
//   one chunk. A test case should never be split in half or merged with
//   another test case, so rows skip the chunker.
import fs from 'node:fs/promises';
import path from 'node:path';
import { extractText, getDocumentProxy } from 'unpdf';

const SUPPORTED = ['.md', '.txt', '.csv', '.pdf'];

export async function loadDocuments(docsDir) {
  const files = await fs.readdir(docsDir);
  const docs = [];

  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    if (!SUPPORTED.includes(ext)) {
      console.log(`  skipped (unsupported type): ${file}`);
      continue;
    }
    const fullPath = path.join(docsDir, file);

    if (ext === '.csv') {
      const records = csvToRecords(await fs.readFile(fullPath, 'utf8'));
      docs.push({ source: file, records });
      console.log(`  loaded: ${file} (${records.length} rows)`);
      continue;
    }

    let text;
    if (ext === '.pdf') {
      const buffer = await fs.readFile(fullPath);
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      ({ text } = await extractText(pdf, { mergePages: true }));
    } else {
      text = await fs.readFile(fullPath, 'utf8');
    }
    docs.push({ source: file, text });
    console.log(`  loaded: ${file} (${text.length} chars)`);
  }
  return docs;
}

// Turn each CSV row into { key, text }:
//   key  = value of the first column (e.g. "TC_LF_012"), used in citations
//   text = "Column: value" lines, so the column names travel with the data
export function csvToRecords(csv) {
  const rows = parseCsv(csv).filter((r) => r.some((cell) => cell.trim()));
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());

  return rows.slice(1).map((cells, i) => {
    const lines = headers
      .map((h, c) => [h, (cells[c] || '').trim()])
      .filter(([h, v]) => h && v) // skip empty cells
      .map(([h, v]) => `${h}: ${v}`);
    return { key: (cells[0] || '').trim() || `row${i + 2}`, text: lines.join('\n') };
  });
}

// Small CSV parser that follows the standard format (RFC 4180), the same one
// Excel and Google Sheets use when you download as CSV:
// - a cell in "double quotes" may contain commas and line breaks
// - "" inside a quoted cell means one " character
export function parseCsv(input) {
  const text = input.replace(/^﻿/, ''); // drop the Excel byte-order mark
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
    } else if (ch === ',') {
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
