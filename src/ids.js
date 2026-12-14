// Test case and scenario IDs typed in questions: cleaned up ("tc rg oo1" -> TC_RG_001),
// expanded ("tc 001" -> that row in every sheet), and checked against the documents in code,
// so an ID that doesn't exist gets a definite answer instead of a guess.
import { chunksFromSource, listSources, withScope } from './vector-store.js';
import { getLayout, parseId } from './layout.js';
import { keyOf, allRows } from './rows.js';

// ---- Test case and scenario IDs ---------------------------------------------
// IDs in the question are checked against every document in code, so "TC_LF_099"
// gets a definite "does not exist" (with the closest real IDs) instead of a guess.
// Which IDs count comes from the data: any ID family the sheets use (TC_, TS_, LOGIN- …).
async function idCheck(text) {
  const layout = await getLayout();
  const asked = [...new Set((text.match(layout.idPattern()) || []).map((s) => s.toUpperCase()))];
  if (!asked.length) return '';
  const known = new Map(); // ID -> source file
  for (const c of await allRows()) known.set(keyOf(c), c.source);
  const lines = await Promise.all(asked.map(async (id) => {
    if (known.has(id)) return `- ${id}: exists in ${known.get(id)}.`;
    const prefix = id.replace(/\d+$/, '');
    const same = [...known.keys()].filter((k) => k.startsWith(prefix)).sort();
    const close = (await suggestIds(id)).map((c) => c.id.split('#')[1]);
    const hint = close.length ? ` Closest real IDs (suggest them, do not answer as if the user meant one): ${close.join(', ')}.` : '';
    return (same.length
      ? `- ${id}: does NOT exist in any document. IDs with this prefix run from ${same[0]} to ${same.at(-1)} (${same.length} in total).`
      : `- ${id}: does NOT exist in any document, and no IDs start with ${prefix}.`) + hint;
  }));
  return `<id_check note="Checked by code against every document. This is definite.">\n${lines.join('\n')}\n</id_check>\n\n`;
}

// IDs with module codes (TC_LF_001, TC_RF_001 …) typed without the code ("tc 001", "TC-1",
// "test case 5") match one row in EVERY sheet of that family.
async function expandShortIds(text) {
  const layout = await getLayout();
  const coded = [...layout.families.values()].filter((f) => f.codes.size);
  if (!coded.length) return [];
  const names = coded.map((f) => f.family).join('|');
  const anyCase = coded.some((f) => f.isCases) ? '|test\\s*case' : '';
  const asked = [...text.matchAll(new RegExp(`\\b(${names}${anyCase})[\\s_#-]*(\\d{1,4})\\b`, 'gi'))];
  if (!asked.length) return [];
  const rows = await allRows();
  return asked.map(([phrase, word, num]) => {
    const family = layout.families.get(word.toUpperCase());
    const wanted = family ? [family] : coded.filter((f) => f.isCases);
    const matches = rows.filter((c) => {
      const id = parseId(keyOf(c));
      return id && id.code && wanted.some((f) => f.family === id.family) && Number(id.num) === Number(num);
    });
    return { phrase, number: num, rows: matches };
  });
}

// "1.5", "test case 6.13": sheets numbered by section (1.1, 1.2, 2.1 …) use just the number
// as the ID. Each one found in the question gets the rows with that ID in the chosen documents,
// and the other documents that have it (to point there when the chosen ones don't).
// Not "HTTP 1.1", "version 2.0" or "1.2.3". When no sheet numbers its rows this way, every
// number comes back with no rows and anyNumbered: false, so "1.5 test case" still gets a
// definite "not found" (see rag.js) instead of going to the AI.
const NUMBERED_ID = /(?<![\w./])(\d{1,3}\.\d{1,3})(?!\w|\.\d)/g;
async function numberedIds(text) {
  const asked = [...text.matchAll(NUMBERED_ID)]
    .filter((m) => !/\b(https?|version|ver|v)\s*$/i.test(text.slice(0, m.index)))
    .map((m) => m[1]);
  if (!asked.length) return [];
  const everyRow = await withScope([], allRows); // all documents, not only the chat's choice
  const numbered = everyRow.filter((c) => /^\d+\.\d+/.test(keyOf(c)));
  const inScope = new Set(await listSources());
  return [...new Set(asked)].map((number) => {
    // "3.5 (2)": the second row numbered 3.5 in a sheet
    const same = numbered.filter((c) => keyOf(c) === number || keyOf(c).startsWith(`${number} (`));
    return {
      number,
      anyNumbered: numbered.length > 0,
      rows: same.filter((c) => inScope.has(c.source)),
      elsewhere: [...new Set(same.filter((c) => !inScope.has(c.source)).map((c) => c.source))],
    };
  });
}

// "1.5 was not found in opencart-logout.csv. Its IDs run from TC_LG_001 to TC_LG_011 …"
async function numberedNotFound(missing) {
  const sources = await listSources();
  const all = await withScope([], listSources);
  const where = sources.length === all.length ? 'your documents'
    : sources.length <= 3 ? sources.join(', ') : 'the documents chosen under "Ask about"';
  const ranges = sources.length <= 3
    ? (await Promise.all(sources.map(async (s) => {
      const ids = (await chunksFromSource(s)).map(keyOf);
      return ids.length ? `${s} has ${ids.length} rows, with IDs from ${ids[0]} to ${ids.at(-1)}.` : '';
    }))).filter(Boolean)
    : [];
  return missing.map(({ number, elsewhere }) => [
    `**${number} was not found** in ${where}.`,
    ...ranges,
    elsewhere.length
      ? `A row numbered ${number} is in: ${elsewhere.slice(0, 8).join(', ')}${elsewhere.length > 8 ? ` and ${elsewhere.length - 8} more` : ''}. `
        + 'Choose one of them (or All documents) under "Ask about" to see it.'
      : 'No other document has a row with that number either.',
  ].join(' ')).join('\n\n');
}

// Loosely typed IDs, in the style the sheets use:
//   "tc rg oo1" -> TC_RG_001 ("o" read as zero), "tc-lf-1" -> TC_LF_001
//   "ts 2", "ts-02", "scenario 12" -> TS_002, TS_002, TS_012
const NOT_MODULE_CODES = new Set(['and', 'for', 'the', 'all', 'of', 'in', 'to', 'is', 'are', 'id', 'no', 'nr', 'num']);

async function normalizeIds(text) {
  const layout = await getLayout();
  for (const f of layout.families.values()) {
    const pad = (digits) => digits.padStart(f.width, '0');
    if (f.codes.size) {
      const loose = new RegExp(`\\b(${f.family})[\\s_-]*([a-z]{2,4})[\\s_-]*([0-9o]*\\d[0-9o]*)\\b`, 'gi');
      text = text.replace(loose, (whole, kind, code, num) => (NOT_MODULE_CODES.has(code.toLowerCase())
        ? whole
        : `${f.family}${f.sep}${code.toUpperCase()}${f.sep}${pad(num.replace(/o/gi, '0'))}`));
    } else {
      // A space is allowed after short codes ("ts 2") and the sheet's own word ("scenario 12"),
      // not after a word like "login", so "login 5 times" stays as it is
      const word = f.alias ? `|${f.alias.replace(/ /g, '\\s*')}` : '';
      const spaced = f.family.length <= 3 ? `${f.family}${word}` : word.slice(1);
      const loose = new RegExp(`\\b(?:(?:${spaced || '(?!)'})[\\s_#-]*|${f.family}[_-]?)(\\d{1,4})\\b`, 'gi');
      text = text.replace(loose, (whole, num) => `${f.family}${f.sep}${pad(num)}`);
    }
  }
  return text;
}

// Closest real IDs for one that doesn't exist: the same number in other modules first
// (TC_RG_001 -> TC_RF_001 Register), then the nearest numbers in the same module.
async function suggestIds(id, max = 3) {
  const want = parseId(id);
  if (!want) return [];
  const layout = await getLayout();
  const likeness = (a = '', b = '') => [...a].filter((ch, i) => b[i] === ch).length * 2 + [...a].filter((ch) => b.includes(ch)).length;
  // "RG" reads like an abbreviation of "Register": its letters appear in that order
  const abbreviates = (a = '', name = '') => Boolean(a) && new RegExp(a.split('').join('.*'), 'i').test(name);
  const scored = (await allRows()).map((c) => {
    const have = parseId(keyOf(c));
    if (!have || have.family !== want.family) return null;
    if (Number(have.num) === Number(want.num) && have.code !== want.code) {
      return { c, score: 100 + likeness(want.code, have.code) + (abbreviates(want.code, layout.moduleName(c.source)) ? 10 : 0) };
    }
    if (have.code === want.code) return { c, score: 50 - Math.abs(Number(have.num) - Number(want.num)) };
    return null;
  }).filter(Boolean);
  return scored.sort((a, b) => b.score - a.score).slice(0, max).map((s) => s.c);
}

// True when the message only asks for IDs: "TC_RG_001", "show TC_LF_099 details"
const LOOKUP_FILLER = /\b(give|me|show|find|get|open|display|tell|what|is|are|the|a|an|details?|info(rmation)?|of|for|about|test|cases?|tc|steps?|please|pls|id|ids)\b|[?.!,:]/gi;
async function isLookupOnly(text) {
  const layout = await getLayout();
  return !text.replace(layout.idPattern(), ' ').replace(LOOKUP_FILLER, ' ').trim();
}

// "TC_RG_001 was not found … Did you mean …", written in code (no AI call)
async function notFoundReply(missing) {
  const layout = await getLayout();
  const prefixSource = new Map(); // TC_LF_ -> its sheet
  const prefixIds = new Map(); // TC_LF_ -> its IDs, for "TC_LF_001 to TC_LF_023"
  for (const s of layout.tables) {
    for (const c of layout.table(s).rows) {
      const id = parseId(keyOf(c));
      if (!id) continue;
      prefixSource.set(id.prefix, s);
      prefixIds.set(id.prefix, [...(prefixIds.get(id.prefix) || []), keyOf(c)]);
    }
  }
  // "Login test case", "test scenario" …
  const what = (prefix) => {
    const t = layout.table(prefixSource.get(prefix));
    const noun = t.noun || 'item';
    return layout.caseTables.includes(t.source) && parseId(`${prefix}1`)?.code ? `${layout.moduleName(t.source)} ${noun}` : noun;
  };
  const describe = (prefix) => {
    const t = layout.table(prefixSource.get(prefix));
    return layout.caseTables.includes(t.source) ? layout.moduleName(t.source) : t.noun || layout.moduleName(t.source);
  };
  const title = (c) => layout.value(c, 'title') || '';
  const parts = [];
  for (const id of missing) {
    const prefix = id.replace(/\d+$/, '');
    const range = (prefixIds.get(prefix) || []).sort();
    const why = prefixSource.has(prefix)
      ? `There is no ${what(prefix)} with that number: they run from ${range[0]} to ${range.at(-1)} (${range.length} in total).`
      : `No IDs start with **${prefix}**. The IDs in your documents start with: `
        + [...prefixSource.keys()].map((p) => `${p} (${describe(p)})`).join(', ') + '.';
    const suggestions = await suggestIds(id);
    parts.push(`**${id} was not found** in your documents. ${why}`
      + (suggestions.length
        ? `\n\nDid you mean:\n${suggestions.map((c) => `- **${c.id.split('#')[1]}** (${layout.moduleName(c.source)}): ${title(c)}`).join('\n')}`
        : ''));
  }
  return { text: parts.join('\n\n'), sources: (await Promise.all(missing.map((id) => suggestIds(id)))).flat() };
}

export { idCheck, expandShortIds, NUMBERED_ID, numberedIds, numberedNotFound, normalizeIds, suggestIds, LOOKUP_FILLER, isLookupOnly, notFoundReply };
