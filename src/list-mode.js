// List questions ("all login test cases", "which failed"): pick the right sheet(s), keep only
// the rows whose result / priority / type match (in code), and send every matching row.
import { search } from './vector-store.js';
import { getLayout, describeTables } from './layout.js';
import { ALL_SOURCES_INTENT, ALL_TEST_CASES, RESULT_WORDS, REFERS_BACK, isFilterOnly } from './intent.js';
import { keyOf, bySource } from './rows.js';
import { outcome, resultText } from './results.js';

const KEYWORD_EXTRAS = 3; // exact-word matches added when a list question fits no sheet
const LIST_MAX = 200;    // most rows sent for one list question (a whole 100+ row sheet fits)

// ---- Which sheet(s) a list question is about --------------------------------
const stem = (w) => w.toLowerCase().replace(/s$/, '');

// Sheets named in the text: "login" -> the sheet whose file name says login (e.g. opencart-login.csv)
async function namedTables(text, layout) {
  layout ??= await getLayout();
  const words = new Set((text.toLowerCase().match(/[a-z0-9]+/g) || []).map(stem));
  // A sheet whose whole name is in the question wins: "products" -> the "Products" sheet,
  // not every sheet with "product" in its name; "catalog product" -> "Catalog Product".
  const full = layout.tables
    .map((s) => ({ s, name: sheetWords(s, layout) }))
    .filter(({ name }) => name.length && name.every((w) => words.has(w)));
  if (full.length) {
    const most = Math.max(...full.map(({ name }) => name.length));
    return full.filter(({ name }) => name.length === most).map(({ s }) => s);
  }
  return layout.tables.filter((s) => layout.moduleWords(s).some((w) => words.has(w)));
}

// The words naming one sheet: the tab of a workbook ("plan.xlsx › Login", or "plan - Login.csv"
// as Google Sheets exports a tab), else the file's own words ("opencart-login.csv")
function sheetWords(source, layout) {
  const tab = source.match(/›\s*(.+)$/)?.[1] ?? source.replace(/\.[a-z0-9]+$/i, '').match(/ - ([^-]+)$/)?.[1];
  if (!tab) return layout.moduleWords(source);
  return (tab.toLowerCase().match(/[a-z0-9]+/g) || []).map(stem);
}

// text = the user's words + the rewritten question; own = the user's words only.
// The first rule that finds something wins.
async function pickListSources(text, top, own = '') {
  const layout = await getLayout();
  const { tables, caseTables } = layout;

  // 0a. A module the USER named beats anything the rewrite added (e.g. a wrong TS_001)
  if (own && !ALL_SOURCES_INTENT.test(own)) {
    const ownNamed = await namedTables(own, layout);
    if (ownNamed.length) return ownNamed;
  }

  // 0b. "all the sheets / across / overall": every sheet (with a result column, for result questions)
  if (ALL_SOURCES_INTENT.test(text)) {
    if (!RESULT_WORDS.test(text)) return tables;
    const withResults = tables.filter((s) => layout.table(s).role.result);
    return withResults.length ? withResults : tables;
  }

  const aboutCases = /\btest\s*cases?\b|\btests\b/i.test(text);

  // 1a. "test cases in TS_002": the sheets whose rows link to that scenario
  const ids = [...new Set((text.match(layout.idPattern()) || []).map((id) => id.toUpperCase()))];
  if (ids.length && aboutCases) {
    const linked = caseTables.filter((s) => {
      const rows = layout.table(s).rows;
      const owns = rows.some((c) => ids.includes(keyOf(c)));
      return !owns && rows.some((c) => ids.some((id) => new RegExp(`^${id}\\b`, 'i').test(layout.linkOf(c))));
    });
    if (linked.length) return linked;
  }

  // 1b. IDs ("TC_LF_099") -> the sheets that use that ID prefix
  const prefixes = [...new Set(ids.map((id) => id.replace(/\d+$/, '')))];
  if (prefixes.length) {
    const byId = tables.filter((s) => layout.table(s).rows.some((c) => prefixes.some((p) => keyOf(c).startsWith(p))));
    if (byId.length) return byId;
  }

  // 1c. Only a kind/priority/result and no topic ("give me negative test cases") -> every
  // test case sheet, even if the rewrite added a module. A follow-up ("only the negative
  // ones") keeps the module from before (1d).
  const words = own || text;
  if (aboutCases && caseTables.length && isFilterOnly(words) && !REFERS_BACK.test(words)) return caseTables;

  // 1d. a sheet named in the question (or the rewrite)
  const named = await namedTables(text, layout);
  if (named.length) return named;

  // 2. "all positive test cases", no sheet named -> every test case sheet
  if (ALL_TEST_CASES.test(text) && caseTables.length) return aboutCases ? caseTables : tables;

  // 2b. A short kind-only message with no earlier module ("negative tests") -> every test case sheet
  if (aboutCases && caseTables.length && isFilterOnly(words)) return caseTables;

  // 3. The sheet most search results come from (only test case sheets if asked about test cases)
  const allowed = new Set(aboutCases && caseTables.length ? caseTables : tables);
  const votes = new Map();
  top.forEach((c, i) => {
    if (allowed.has(c.source)) votes.set(c.source, (votes.get(c.source) || 0) + (top.length - i));
  });
  const best = [...votes].sort((a, b) => b[1] - a[1])[0];
  return best ? [best[0]] : [];
}

// ---- Filtering rows in code -------------------------------------------------
// "failed test cases from all sheets": the code keeps only rows whose result / priority /
// type match, so the AI reads 8 rows, not 61. Faster, cheaper, nothing to overlook.
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The question's words for each kind of result. What a cell means, whatever a sheet calls
// it ("Fail", "KO", "Not run" …), is decided in results.js.
const RESULT_WORDS_FOR = {
  fail: /\bfail(ed|ing|s|ures?)?\b/i,
  pass: /\bpass(ed|ing|es)?\b/i,
  blocked: /\b(blocked|not\s+executed|not\s+run|skipped)\b/i,
};
// "not matched / mismatch / differ" = every result except passed ones
const MISMATCH_WORDS = /\b(mismatch(ed|es)?|(not|n.t|un)\s*match(ed|es|ing)?|differ(s|ent|ence)?)\b/i;
// Filter by result only for questions about tests or runs, so "What happens after
// 5 failed login attempts?" (about behaviour) is not filtered
const RESULT_CONTEXT = /\b(tests?|cases?|results?|status|sheets?|tabs?|modules?|runs?|executed|tc_\w+)\b/i;

// -> [{ role, field, values: Set }]: AND between fields, OR within one; only values found in the rows
function detectFilters(text, rows, layout = describeTables(bySource(rows))) {
  const filters = [];
  const valuesOf = (role) => new Set(rows.map((r) => layout.value(r, role)).filter(Boolean));
  const named = (values) => new Set([...values].filter((v) => new RegExp(`\\b${escapeRe(v)}\\b`, 'i').test(text)));

  const results = valuesOf('result');
  if (results.size && RESULT_CONTEXT.test(text)) {
    const want = named(results);
    for (const v of results) {
      const kind = outcome(v);
      if (RESULT_WORDS_FOR[kind]?.test(text)) want.add(v);
      if (MISMATCH_WORDS.test(text) && kind !== 'pass') want.add(v);
    }
    if (want.size && want.size < results.size) filters.push({ role: 'result', field: layout.label('result'), values: want });
  }

  const priorities = valuesOf('priority'); // e.g. High/Medium/Low for test cases, P0–P4 for scenarios
  const wantP = named(priorities);
  if (wantP.size && wantP.size < priorities.size) filters.push({ role: 'priority', field: layout.label('priority'), values: wantP });

  // Type: e.g. Positive / Negative ("negative test cases", "positive login tests")
  const types = valuesOf('type');
  if (types.size && RESULT_CONTEXT.test(text)) {
    const wantT = named(types);
    if (wantT.size && wantT.size < types.size) filters.push({ role: 'type', field: layout.label('type'), values: wantT });
  }

  return filters;
}
const describeFilters = (filters) =>
  filters.map((f) => `${f.field} = ${[...new Set([...f.values].map(resultText))].join(' or ')}`).join(' and ');

// ---- Search -----------------------------------------------------------------
// Normal question: the TOP_K closest chunks. List question: every matching row of the
// chosen sheet(s), plus the top results from other documents (e.g. the overview).
async function retrieve(query, wantsList, text = query, own = '') {
  const top = await search(query);
  if (!wantsList || !top.length) return { chunks: top, listOf: null };

  const sources = await pickListSources(text, top, own);
  if (!sources.length) {
    // No sheet fits ("payment test cases": none exist). Add exact-word matches, so a rare
    // word in one row ("Recurring Payments") is seen and the answer can say what exists.
    const seen = new Set(top.map((c) => c.id));
    const wordHits = (await search(query, KEYWORD_EXTRAS, 'keyword')).filter((c) => c.keyword > 0 && !seen.has(c.id));
    return { chunks: [...top, ...wordHits], listOf: null };
  }
  const layout = await getLayout();
  const rows = sources.flatMap((s) => layout.table(s).rows);
  const filters = detectFilters(text, rows, layout);
  if (!filters.length && rows.length <= top.length) return { chunks: top, listOf: null };

  const matched = filters.length
    ? rows.filter((r) => filters.every((f) => f.values.has(layout.value(r, f.role))))
    : rows;
  // "Why did TC_LG_003 fail?" when it passed: the filter drops the very row the question names.
  // Send it as well, but not as a match, so the AI can correct the question from the real row.
  const askedIds = new Set((text.match(layout.idPattern()) || []).map((id) => id.toUpperCase()));
  const named = rows.filter((r) => askedIds.has(keyOf(r)) && !matched.includes(r));

  // Too many rows: send the ones closest to the question (in sheet order), not just the first
  let kept = matched;
  if (matched.length > LIST_MAX) {
    const rank = new Map((await search(query, LIST_MAX * 4)).map((c, i) => [c.id, i]));
    const best = new Set([...matched].sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity)).slice(0, LIST_MAX));
    kept = matched.filter((c) => best.has(c));
  }
  // Keep search scores where a row was also a top result; add top results from other documents
  const scored = new Map(top.map((c) => [c.id, c]));
  const withScores = (c) => scored.get(c.id) || c;
  const sent = kept.map(withScores);
  const extras = top.filter((c) => !sources.includes(c.source));
  return {
    chunks: [...sent, ...named.map(withScores), ...extras],
    // Counts cover ALL rows of the chosen sheets ("18 of 23 passed" survives filtering)
    summaryRows: rows,
    listOf: {
      source: sources.join(' + '),
      total: rows.length,
      matched: matched.length,
      sent: sent.length,
      named: named.map(keyOf), // sent too, though they don't match the filters
      extras: extras.length,
      filters: filters.length ? describeFilters(filters) : null,
    },
  };
}

export { namedTables, pickListSources, detectFilters, describeFilters, retrieve };
