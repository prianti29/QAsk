// Turn an answer table into CSV or Excel (.xlsx) files, or tab-separated text (for
// pasting into Excel / Google Sheets), and a whole answer into plain text. Plain script: app.js uses window.TableExport, and the
// unit tests import this file and read globalThis.TableExport.
(function () {
  // Read a <table> into rows of cell text. Line breaks inside a cell (<br>) are kept.
  function tableToRows(table) {
    return [...table.querySelectorAll('tr')].map((tr) => [...tr.children].map((cell) => {
      const copy = cell.cloneNode(true);
      copy.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      return copy.textContent.trim();
    }));
  }

  // Quote a cell when it holds the separator, a quote or a line break ("" escapes a quote)
  function quote(cell, sep) {
    const s = String(cell ?? '');
    return s.includes(sep) || /["\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function join(rows, sep) {
    return rows.map((r) => r.map((c) => quote(c, sep)).join(sep)).join('\r\n');
  }

  const toCsv = (rows) => join(rows, ',');
  const toTsv = (rows) => join(rows, '\t');

  // "answer-table-2026-12-04-1530.csv" (or .xlsx)
  function exportFileName(ext, date = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `answer-table-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}.${ext}`;
  }

  // ---- Excel (.xlsx) without a library ----
  // An .xlsx file is a zip of a few XML files. We write them uncompressed ("stored"),
  // which Excel, LibreOffice and Google Sheets all open.

  const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  function crc32(bytes) {
    let c = 0xffffffff;
    for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  // files: [[name, text], ...] -> zip file bytes
  function zip(files, date = new Date()) {
    const enc = new TextEncoder();
    const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
    const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    const parts = [];
    const central = [];
    let offset = 0;
    for (const [name, text] of files) {
      const nameBytes = enc.encode(name);
      const data = enc.encode(text);
      const crc = crc32(data);
      const local = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, time, 2], [12, day, 2],
        [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, nameBytes.length, 2], [28, 0, 2]]
        .forEach(([at, v, size]) => (size === 4 ? local.setUint32(at, v, true) : local.setUint16(at, v, true)));
      const entry = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, time, 2], [14, day, 2],
        [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, nameBytes.length, 2], [30, 0, 2],
        [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, offset, 4]]
        .forEach(([at, v, size]) => (size === 4 ? entry.setUint32(at, v, true) : entry.setUint16(at, v, true)));
      parts.push(new Uint8Array(local.buffer), nameBytes, data);
      central.push(new Uint8Array(entry.buffer), nameBytes);
      offset += 30 + nameBytes.length + data.length;
    }
    const centralSize = central.reduce((n, p) => n + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, centralSize, 4], [16, offset, 4]]
      .forEach(([at, v, size]) => (size === 4 ? end.setUint32(at, v, true) : end.setUint16(at, v, true)));
    const all = [...parts, ...central, new Uint8Array(end.buffer)];
    const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of all) { out.set(p, at); at += p.length; }
    return out;
  }

  // Escape for XML, and drop control characters XML doesn't allow
  // eslint-disable-next-line no-control-regex -- removing control characters is the point
  const xml = (s) => String(s ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // 0 -> A, 25 -> Z, 26 -> AA
  function columnName(i) {
    let s = '';
    for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
    return s;
  }

  const NS = 'http://schemas.openxmlformats.org/';
  const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  // rows -> .xlsx bytes. First row bold and frozen, cells wrap and align top,
  // columns sized to their longest line (up to a limit).
  function toXlsx(rows, sheetName = 'Answer') {
    const widths = [];
    rows.forEach((r) => r.forEach((c, i) => {
      const longest = Math.max(0, ...String(c ?? '').split('\n').map((l) => l.length));
      widths[i] = Math.max(widths[i] || 8, Math.min(longest + 2, 60));
    }));
    const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
    const sheetRows = rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => (
      `<c r="${columnName(x)}${y + 1}" t="inlineStr" s="${y === 0 ? 1 : 2}"><is><t xml:space="preserve">${xml(c)}</t></is></c>`
    )).join('')}</row>`).join('');

    return zip([
      ['[Content_Types].xml', XML_HEAD + `<Types xmlns="${NS}package/2006/content-types">`
        + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        + '<Default Extension="xml" ContentType="application/xml"/>'
        + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        + '</Types>'],
      ['_rels/.rels', XML_HEAD + `<Relationships xmlns="${NS}package/2006/relationships">`
        + `<Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>`
        + '</Relationships>'],
      ['xl/workbook.xml', XML_HEAD + `<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships">`
        + `<sheets><sheet name="${xml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', XML_HEAD + `<Relationships xmlns="${NS}package/2006/relationships">`
        + `<Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>`
        + `<Relationship Id="rId2" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/>`
        + '</Relationships>'],
      ['xl/styles.xml', XML_HEAD + `<styleSheet xmlns="${NS}spreadsheetml/2006/main">`
        + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
        + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
        + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
        + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        + '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
        + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>'
        + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
        + '</styleSheet>'],
      ['xl/worksheets/sheet1.xml', XML_HEAD + `<worksheet xmlns="${NS}spreadsheetml/2006/main">`
        + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
        + (cols ? `<cols>${cols}</cols>` : '') + `<sheetData>${sheetRows}</sheetData></worksheet>`],
    ]);
  }

  // A rendered answer as plain text that reads like it looks: list numbers and bullets
  // kept, one line per list item, table cells separated by tabs.
  const BLOCK = /^(P|H[1-6]|PRE|DIV|BLOCKQUOTE|TABLE|UL|OL)$/;
  function answerToText(root) {
    const lines = [''];
    const newLine = () => { if (lines[lines.length - 1].trim()) lines.push(''); };
    const blankLine = () => { newLine(); if (lines[lines.length - 2]?.trim()) lines.push(''); };
    const add = (s) => { lines[lines.length - 1] += s; };

    function walk(node, depth) {
      if (node.nodeType === 3) {
        const s = node.textContent.replace(/\s+/g, ' ');
        if (s.trim() || lines[lines.length - 1]) add(s);
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = node.tagName;
      if (tag === 'BR') return lines.push('');
      if (tag === 'HR') { blankLine(); add('---'); return blankLine(); }
      if (tag === 'LI') {
        newLine();
        const list = node.parentElement;
        const n = [...list.children].indexOf(node) + (Number(list.getAttribute('start')) || 1);
        add('   '.repeat(Math.max(depth - 1, 0)) + (list.tagName === 'OL' ? `${n}. ` : '• '));
        node.childNodes.forEach((c) => walk(c, depth));
        return newLine();
      }
      if (tag === 'TR') {
        newLine();
        [...node.children].forEach((cell, i) => {
          add((i ? '\t' : '') + cell.textContent.replace(/\s+/g, ' ').trim());
        });
        return newLine();
      }
      const block = BLOCK.test(tag);
      if (block) (tag === 'UL' || tag === 'OL') && depth ? newLine() : blankLine();
      node.childNodes.forEach((c) => walk(c, depth + (tag === 'UL' || tag === 'OL' ? 1 : 0)));
      if (block) blankLine();
    }

    walk(root, 0);
    return lines.map((l) => l.replace(/ +$/, '').replace(/^ (?=\S)/, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  globalThis.TableExport = { tableToRows, toCsv, toTsv, toXlsx, crc32, columnName, exportFileName, answerToText };
})();
