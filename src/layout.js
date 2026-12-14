// Learns how the indexed sheets are laid out, so any test case sheets work, not one fixed
// format. From the data itself it finds:
//   - which column is the ID, title, result/status, priority/severity or type, and which
//     column links a row to another sheet (e.g. a test case's "Test Scenario: TS_002 …")
//   - which sheets hold test cases, and which are lists they link to (scenarios, requirements)
//   - what the IDs look like (TC_LF_001, TS_002, LOGIN-01, BUG12), for typo fixes and checks
import { listSources, chunksFromSource } from './vector-store.js';

// A sheet: rows indexed one chunk each (CSV, an Excel sheet, a JSON list). Older indexes have no flag.
const isTable = (source, rows) => rows[0]?.table || /\.(csv|tsv)$/i.test(source);
const norm = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Column names for each role. Result, priority and type must also hold short categories.
const ROLES = {
  result: /^(test |execution |run )?(result|status|outcome|verdict)$|^pass fail$/,
  priority: /\b(priority|severity|criticality|importance)\b/,
  type: /^(test |case )?(type|category|kind|polarity|nature)$/,
};
const TITLE_NAMES = [/\b(title|summary|name)\b/, /^(test )?(case|scenario)$/, /\bdescription\b/];

// ---- Rows -------------------------------------------------------------------
// Ingest stores a row as "[file]" then one "Column: value" line per filled cell. A value can
// span several lines, so only names that start a line in most rows count as columns.
// Cells often hold JSON (API tests): its lines are indented or start with a quote, which the
// loader's trimmed headers never do, so `    "type": "error"` is not a column. Nor is "https://…".
const columnName = (line) => line.match(/^(?![\s"']|https?:\/\/)([^:\n[\]]{1,60}):/i)?.[1];

function columnsOf(rows) {
  const counts = new Map();
  for (const r of rows) {
    const seen = new Set();
    for (const line of r.text.split('\n')) {
      const name = columnName(line);
      if (name) seen.add(name);
    }
    for (const name of seen) counts.set(name, (counts.get(name) || 0) + 1);
  }
  // The first column (the ID) is in every row; keep the sheet's own column order
  const order = [];
  for (const line of rows[0]?.text.split('\n') || []) {
    const name = columnName(line);
    if (name && !order.includes(name)) order.push(name);
  }
  for (const name of counts.keys()) if (!order.includes(name)) order.push(name);
  return order.filter((name) => counts.get(name) >= Math.max(1, rows.length * 0.3));
}

function fieldsOf(text, columns) {
  const fields = new Map();
  let current = null;
  for (const line of text.split('\n')) {
    const name = columnName(line);
    if (name && columns.includes(name)) {
      current = name;
      fields.set(name, line.slice(name.length + 1).trim());
    } else if (current) {
      fields.set(current, `${fields.get(current)}\n${line}`);
    }
  }
  return fields;
}

// ---- IDs --------------------------------------------------------------------
// "TC_LF_001" -> family TC, code LF, number 001 · "TS_002" -> TS, no code · "LOGIN-01" -> LOGIN
const ID_SHAPE = /^([A-Za-z]{2,10})(?:([_-])([A-Za-z]{1,6}))?([_-]?)(\d{1,6})$/;
export function parseId(key) {
  const m = String(key).toUpperCase().match(ID_SHAPE);
  if (!m || /^ROW$/.test(m[1])) return null; // "row5" = a row with an empty first cell
  const [, family, sep1, code, sep2, num] = m;
  return { family, code: code || '', sep: sep1 || sep2 || '', num, prefix: String(key).toUpperCase().slice(0, -num.length) };
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---- Layout -----------------------------------------------------------------
// bySource: Map source -> its chunks. Pure, so tests can build one from any rows.
export function describeTables(bySource) {
  const tables = new Map();
  for (const [source, rows] of bySource) {
    if (!rows.length || !isTable(source, rows)) continue;
    const columns = columnsOf(rows);
    const fields = new Map(rows.map((r) => [r.id, fieldsOf(r.text, columns)]));
    const valuesOf = (col) => rows.map((r) => fields.get(r.id).get(col)).filter(Boolean);
    const categorical = (col) => {
      const values = valuesOf(col);
      const distinct = new Set(values);
      return values.length && distinct.size <= Math.max(8, rows.length / 2) && [...distinct].every((v) => v.length <= 40);
    };
    const role = {};
    for (const [r, re] of Object.entries(ROLES)) {
      role[r] = columns.slice(1).find((c) => re.test(norm(c)) && categorical(c)) || null;
    }
    const used = new Set([columns[0], ...Object.values(role)]);
    // Title: a column named like one, else the first text column after the ID
    role.title = TITLE_NAMES.map((re) => columns.slice(1).find((c) => !used.has(c) && re.test(norm(c)))).find(Boolean)
      || columns.slice(1).find((c) => !used.has(c) && valuesOf(c).some((v) => v.split(' ').length >= 3)) || null;
    const noun = norm(columns[0] || '').replace(/\b(id|ids|key|no|nr|number|ref|reference)\b/g, '').replace(/\s+/g, ' ').trim();
    tables.set(source, { source, rows, columns, fields, idColumn: columns[0], role, noun, link: null, isParent: false });
  }

  // Links: a column whose values start with IDs of another sheet ("TS_002 Login Functionality")
  const ownerOf = new Map(); // ID -> sheet, and ID family ("TS") -> sheet
  for (const t of tables.values()) {
    for (const r of t.rows) {
      const key = r.id.split('#')[1].toUpperCase();
      ownerOf.set(key, t.source);
      const family = parseId(key)?.family;
      if (family && !ownerOf.has(`family:${family}`)) ownerOf.set(`family:${family}`, t.source);
    }
  }
  const ownerOfValue = (token) => ownerOf.get(token) || ownerOf.get(`family:${parseId(token)?.family}`);
  for (const t of tables.values()) {
    for (const col of t.columns.slice(1)) {
      const filled = t.rows.map((r) => t.fields.get(r.id).get(col)).filter(Boolean);
      const hits = filled.map((v) => {
        const owner = ownerOfValue(v.split(/[\s,;:]/)[0].toUpperCase());
        return owner && owner !== t.source ? owner : null;
      }).filter(Boolean);
      if (hits.length && hits.length >= filled.length * 0.5) {
        t.link = { column: col, target: hits[0] };
        tables.get(hits[0]).isParent = true;
        break;
      }
    }
  }

  // Test case sheets: not a list that others link to, and not named as scenarios/requirements/bugs
  const NOT_CASES = /\b(scenarios?|requirements?|stor(y|ies)|epics?|features?|bugs?|defects?|issues?)\b/;
  let caseTables = [...tables.values()].filter((t) => !t.isParent && !NOT_CASES.test(`${t.noun} ${norm(t.source)}`));
  if (!caseTables.length) caseTables = [...tables.values()].filter((t) => !t.isParent);
  // An ID column called just "ID" says nothing: call those rows test cases
  for (const t of caseTables) t.noun ||= 'test case';

  // Module names from file names: drop words every sheet shares ("opencart") and generic ones
  const GENERIC = new Set(['test', 'tests', 'case', 'cases', 'testcase', 'testcases', 'csv', 'tsv', 'xlsx', 'xlsm', 'xls', 'ods',
    'json', 'md', 'txt', 'pdf', 'doc', 'docs', 'sheet', 'data']);
  const stem = (w) => w.replace(/s$/, '');
  const words = (s) => norm(s.replace(/\.[a-z0-9]+$/i, '')).split(' ').filter(Boolean);
  const all = [...tables.keys()];
  const common = all.length > 1 ? words(all[0]).filter((w) => all.every((s) => words(s).includes(w))) : [];
  const moduleWords = (source) => words(source).filter((w) => !GENERIC.has(w) && !common.includes(w)).map(stem);

  // ID families: TC (with module codes LF, RF, LG), TS, LOGIN …
  const families = new Map();
  for (const t of tables.values()) {
    for (const r of t.rows) {
      const id = parseId(r.id.split('#')[1]);
      if (!id) continue;
      const f = families.get(id.family) || { family: id.family, sep: id.sep, codes: new Set(), widths: new Map(), tables: new Set() };
      if (id.code) f.codes.add(id.code);
      f.widths.set(id.num.length, (f.widths.get(id.num.length) || 0) + 1);
      f.tables.add(t.source);
      families.set(id.family, f);
    }
  }
  for (const f of families.values()) {
    f.width = [...f.widths].sort((a, b) => b[1] - a[1])[0][0];
    f.isCases = [...f.tables].some((s) => caseTables.includes(tables.get(s)));
    const last = tables.get([...f.tables][0]).noun.split(' ').at(-1);
    f.alias = f.codes.size || !last ? null : last === 'case' ? 'test case' : last;
  }
  // A word that fits several families ("test case 5" with CHK- and CART- sheets) is ambiguous
  const aliasCount = new Map();
  for (const f of families.values()) if (f.alias) aliasCount.set(f.alias, (aliasCount.get(f.alias) || 0) + 1);
  for (const f of families.values()) if (aliasCount.get(f.alias) > 1) f.alias = null;
  const familyNames = [...families.keys()].sort((a, b) => b.length - a.length);

  return {
    tables: [...tables.keys()],
    caseTables: caseTables.map((t) => t.source),
    table: (source) => tables.get(source),
    value: (chunk, roleName) => {
      const t = tables.get(chunk.source);
      const col = t?.role[roleName];
      return col ? t.fields.get(chunk.id)?.get(col) : undefined;
    },
    label: (roleName) => {
      const names = [...new Set([...tables.values()].map((t) => t.role[roleName]).filter(Boolean))];
      return names.length === 1 ? names[0] : roleName[0].toUpperCase() + roleName.slice(1);
    },
    linkOf: (chunk) => {
      const t = tables.get(chunk.source);
      return t?.link ? t.fields.get(chunk.id)?.get(t.link.column) || '' : '';
    },
    moduleWords,
    moduleName: (source) => {
      const w = moduleWords(source).join(' ');
      return w ? w[0].toUpperCase() + w.slice(1) : source;
    },
    families,
    // Any ID of a known family, even one that doesn't exist (TC_RG_001), so it can be checked
    idPattern: () => (familyNames.length
      ? new RegExp(`\\b(?:${familyNames.map(escapeRe).join('|')})(?:[_-]?[A-Z]{1,6})?[_-]?\\d{1,6}\\b`, 'gi')
      : /(?!)/g),
  };
}

// The layout of the documents this request may use (all, or the chat's chosen files),
// rebuilt when they change. A few are kept, so switching between them stays fast.
const cached = new Map();
export async function getLayout() {
  const sources = await listSources();
  const bySource = new Map(await Promise.all(sources.map(async (s) => [s, await chunksFromSource(s)])));
  const signature = [...bySource].map(([s, rows]) => `${s}:${rows.length}:${rows[0]?.text.length}`).join('|');
  if (!cached.has(signature)) {
    if (cached.size >= 6) cached.delete(cached.keys().next().value);
    cached.set(signature, describeTables(bySource));
  }
  return cached.get(signature);
}
