// STEP 5 of RAG: GENERATE — give the AI model (Claude or Gemini, see llm.js)
// the retrieved chunks and the question.
//
// The model only sees the chunks we found, so it answers from YOUR documents,
// and we ask it to cite the chunk ids it used.
//
// Two extra steps make it behave like a real chat:
//   A. FOLLOW-UPS: "i want all test cases" after a question about login only makes
//      sense with the conversation. Claude first rewrites it into a standalone
//      question ("List all login page test cases") which is then used for search.
//   B. LIST QUESTIONS: "give me / list / all ..." needs EVERY matching row, not just
//      the top TOP_K chunks. We find the document the question is about and send
//      all of its chunks (up to LIST_MAX).
import { complete, streamText, providerName } from './llm.js';
import { search, chunksFromSource, listSources } from './vector-store.js';

const KEYWORD_EXTRAS = 3; // exact-word matches added when a list question fits no table
const LIST_MAX = 100;    // most chunks sent for a "list all" question (all 61 test cases fit)
// "from all the sheets", "across modules", "overall", "in total" -> every table file, not one
const ALL_SOURCES_INTENT = new RegExp('\\b(' + [
  '(all|every|each|both)\\s+(of\\s+)?(the\\s+)?(sheets?|tabs?|modules?|files?|documents?|areas?|sections?|features?)',
  'across', 'overall', 'in\\s+total', 'altogether', 'everything', 'whole\\s+(document|sheet|project)',
].join('|') + ')\\b', 'i');
// "all test cases", "all positive test cases", "all the negative tests": every test-case
// table, unless the question names one ("all login test cases" -> login only).
const ALL_TEST_CASES = /\ball\s+(of\s+)?(the\s+)?([a-z-]+\s+){0,2}(test\s*cases?|tests)\b/i;
// Result/status words: for these, only tables that have a Result column are relevant
const RESULT_WORDS = /\b(fail(ed|ing|s)?|pass(ed|ing|es)?|blocked|status|results?|mismatch(ed|es)?|match(ed|es|ing)?|differ|executed|priority|priorities)\b/i;
// Words that point back to the earlier conversation ("only the failed ones", "what about those")
const REFERS_BACK = /\b(them|those|these|it|its|that|this|they|their|ones?|more|also|only|same|other|another|again|instead|rest|previous|above|earlier)\b|^\s*(and|or|but|what about|how about|same for|for|in)\b|^\s*\S+(\s+\S+)?\s*\??\s*$/i;
const HISTORY_TURNS = 3;  // previous question/answer pairs kept for follow-ups
// Questions that need EVERY row of a document, not just the closest few:
// lists ("all", "give me", "give login test cases"), counts ("how many"), and
// result/status checks ("failed", "passed", "not matched", "differ"), which compare every row.
const LIST_INTENT = new RegExp('\\b(' + [
  'all', 'every', 'each', 'list', 'entire', 'complete', 'full', 'whole', 'how many', 'give me', 'show me',
  // "give/show/get ... test cases": asking for several, even without "all" or "me"
  '(give|show|get|display|provide|fetch|send|need|want)\\b[^.?!]*\\b(test\\s*cases|tests|scenarios|cases)',
  'fail(ed|ing|s)?', 'pass(ed|ing|es)?', 'blocked', 'status', 'results?', 'priority', 'priorities', 'high', 'medium', 'low',
  'mismatch(ed|es)?', '(not|n.t|un)\\s*match(ed|es|ing)?', 'match(ed|es|ing)?', 'differ(s|ent|ence)?', 'compare[ds]?',
].join('|') + ')\\b', 'i');

// Greetings, test pings and one-word replies are not questions about the documents.
const NOT_A_QUESTION = new RegExp('^\\s*(' + [
  'test(ing)?', 'hi+', 'hello', 'hey', 'yo', 'ok(ay)?', 'k', 'thanks?', 'thank you', 'thx', 'yes', 'no', 'cool',
  'good( morning| afternoon| evening)?', 'bye', 'hmm+', '\\?+', '\\.+',
].join('|') + ')[\\s!.?]*$', 'i');
const NOT_A_QUESTION_REPLY = `Hi! I answer questions about your QA documents. Try for example:
- *Which login test cases failed?*
- *Give me all high priority register test cases*
- *What happens after 5 failed login attempts?*
- *How many test cases passed in total?*`;

const SYSTEM_PROMPT = `You are TestDocs GPT, an assistant for a software QA team.
Answer questions using ONLY the document excerpts provided inside <documents>.
Rules:
- Cite the excerpts you used inline, like [opencart-login.csv#TC_LF_001].
- If the excerpts do not contain the answer, say so plainly. Do not invent requirements, test cases or bug ids.
- If <documents> says it is the COMPLETE set of rows from a file, include every matching row in your answer, not a sample.
- Never ask the user to share, upload, paste or provide files, excerpts or documents. If something is missing, say what is missing and what the documents DO contain about it (e.g. a planned scenario), then stop.
- When listing test cases or bugs, use their ids exactly as written.
- If <id_check> says an ID does NOT exist, say clearly that it was not found and offer the closest real IDs it lists. Never show another test case as if it were the one asked for.
- If a <result_summary> is given, its counts and IDs are exact: list every test case it names for the result asked about (e.g. all "Fail" IDs in the table) and use its numbers.
- "Positive" test cases check valid input and the normal successful flow; "negative" ones check invalid input, errors, limits or security. If no column says which it is, decide from each test case's title, steps and expected result, include every row that fits, and say that you classified them that way.
- Format with Markdown. Use a table when listing several test cases (columns such as ID, Title, Expected Result). When listing failed, blocked or mismatched test cases, always add an Actual Result column: what went wrong is the point of the question.
- If the message is not a clear question or request about the documents (a single vague word, a greeting, random text), do not list document content: say briefly that you need a question and give one or two example questions.
- Keep answers practical; earlier messages in the conversation are context for follow-up questions.`;

const REWRITE_PROMPT = `Rewrite the user's latest message as one standalone search question about QA documents, using the conversation for missing context (topic, module, test case IDs).
If the latest message is already standalone or starts a new topic, return it unchanged.
Carry over a module, page or IDs only when the latest message continues the previous request (e.g. "i want all of them", "only the failed ones", "what about register?").
If the latest message asks for a new kind of test case without naming a module (e.g. "give all positive test cases", "list all negative tests"), it means across ALL modules: do not add a module, page, scenario or IDs from earlier messages.
Keep every test case or scenario ID exactly as the user wrote it. Never correct, complete or replace an ID (TC_RG_001 stays TC_RG_001).
Reply with only the question.`;

// A. Turn a follow-up into a standalone question (only when there is history).
async function standaloneQuestion(question, history) {
  if (!history.length) return question;
  const convo = history
    .map((h) => `User: ${h.question}\nAssistant: ${h.answer.slice(0, 500)}`)
    .join('\n\n');
  const text = await complete({
    system: REWRITE_PROMPT,
    maxTokens: 300,
    effort: 'low',
    messages: [{ role: 'user', content: `<conversation>\n${convo}\n</conversation>\n\nLatest message: ${question}` }],
  });
  return text || question;
}

// B. Pick the chunks to send to Claude.
// wantsList: the user's own words OR the rewritten question ask for a full list
// (the rewrite sometimes drops "all", so both are checked).
// Words in a file name that identify its topic: "opencart-test-scenarios.csv" -> ["scenario"].
const GENERIC_NAME_WORDS = new Set(['opencart', 'test', 'tests', 'case', 'cases', 'csv', 'md', 'txt', 'pdf', 'doc', 'docs']);
const stem = (w) => w.toLowerCase().replace(/s$/, '');
const nameWords = (source) =>
  source.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !GENERIC_NAME_WORDS.has(w)).map(stem);

// Table files a text names by a word of their file name ("login" -> opencart-login.csv)
async function namedTables(text) {
  const tables = (await listSources()).filter((s) => s.endsWith('.csv'));
  const words = new Set((text.toLowerCase().match(/[a-z0-9]+/g) || []).map(stem));
  return tables.filter((s) => nameWords(s).some((w) => words.has(w)));
}

// Which table documents (CSV files, one row per chunk) is a list question about?
// text = the user's words + the rewritten question; own = the user's words only.
//  1. files whose name matches a word in the question ("login" -> opencart-login.csv)
//  2. otherwise the table file that most of the top search results come from
async function pickListSources(text, top, own = '') {
  const tables = (await listSources()).filter((s) => s.endsWith('.csv'));

  // A module the USER named beats anything the rewrite added (e.g. a wrong TS_001):
  // "Give me login test cases" -> opencart-login.csv, whatever the rewrite says.
  if (own && !ALL_SOURCES_INTENT.test(own)) {
    const ownNamed = await namedTables(own);
    if (ownNamed.length) return ownNamed;
  }

  // 0. "all the sheets / across modules / overall": every table. For result questions
  //    keep only tables that have a Result column (test cases, not the scenario list).
  if (ALL_SOURCES_INTENT.test(text)) {
    if (!RESULT_WORDS.test(text)) return tables;
    const withResults = [];
    for (const s of tables) {
      if ((await chunksFromSource(s)).some((c) => /^Result:/m.test(c.text))) withResults.push(s);
    }
    return withResults.length ? withResults : tables;
  }

  // Tables of test cases (rows with a "Test Case ID"), as opposed to e.g. the scenario list
  const caseTables = [];
  for (const s of tables) {
    if ((await chunksFromSource(s)).some((c) => /^Test Case ID:/m.test(c.text))) caseTables.push(s);
  }
  const aboutCases = /\btest\s*cases?\b|\btests\b/i.test(text);

  // 1a. "test cases in TS_002": a scenario ID, but the question wants its TEST CASES ->
  //     the test-case files whose rows belong to that scenario ("Test Scenario: TS_002 ...")
  const ids = [...new Set((text.match(ID_PATTERN) || []).map((id) => id.toUpperCase()))];
  if (ids.length && aboutCases) {
    const linked = [];
    for (const s of caseTables) {
      const rows = await chunksFromSource(s);
      const own = rows.some((c) => ids.includes(c.id.split('#')[1].toUpperCase()));
      if (!own && rows.some((c) => ids.some((id) => new RegExp(`^Test Scenario: *${id}\\b`, 'mi').test(c.text)))) linked.push(s);
    }
    if (linked.length) return linked;
  }

  // 1b. IDs in the question ("TC_LF_099") -> the files whose rows use that ID prefix
  const prefixes = [...new Set(ids.map((id) => id.replace(/\d+$/, '')))];
  if (prefixes.length) {
    const byId = [];
    for (const s of tables) {
      const keys = (await chunksFromSource(s)).map((c) => c.id.split('#')[1].toUpperCase());
      if (keys.some((k) => prefixes.some((p) => k.startsWith(p)))) byId.push(s);
    }
    if (byId.length) return byId;
  }

  // 1c. files whose name matches a word in the question ("login" -> opencart-login.csv)
  const named = await namedTables(text);
  if (named.length) return named;

  // 2. "all positive test cases" with no file named -> every test-case table
  if (ALL_TEST_CASES.test(text) && caseTables.length) return aboutCases ? caseTables : tables;

  // 3. Otherwise: the table most search results come from (test-case tables only
  //    when the question asks about test cases)
  const allowed = aboutCases && caseTables.length ? new Set(caseTables) : new Set(tables);
  const votes = new Map();
  top.forEach((c, i) => {
    if (allowed.has(c.source)) votes.set(c.source, (votes.get(c.source) || 0) + (top.length - i));
  });
  const best = [...votes].sort((a, b) => b[1] - a[1])[0];
  return best ? [best[0]] : [];
}

// text = the user's words + the rewritten question (used to spot file names).
// ---- Filtering rows in code -------------------------------------------------
// "failed test cases from all sheets" doesn't need all 61 rows: the code keeps only
// rows whose Result / Priority match the question, so Claude reads 8 rows, not 61.
// Faster, cheaper, and nothing to overlook.
const fieldValue = (text, name) => (text.match(new RegExp(`^${name}: *(.+)$`, 'm')) || [])[1]?.trim();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Words that mean a Result value. Values not listed here (e.g. "Skipped") match by name.
const RESULT_WORDS_FOR = {
  Fail: /\bfail(ed|ing|s|ures?)?\b/i,
  Pass: /\bpass(ed|ing|es)?\b/i,
  Blocked: /\b(blocked|not\s+executed|not\s+run)\b/i,
};
// "not matched / mismatch / differ" = every result except Pass
const MISMATCH_WORDS = /\b(mismatch(ed|es)?|(not|n.t|un)\s*match(ed|es|ing)?|differ(s|ent|ence)?)\b/i;
// Only filter by result when the question is about test cases or runs. This keeps
// "What happens after 5 failed login attempts?" (a question about behaviour) unfiltered.
const RESULT_CONTEXT = /\b(tests?|cases?|results?|status|sheets?|tabs?|modules?|runs?|executed|tc_\w+)\b/i;

// Returns [{ field, values:Set }] (AND between fields, OR within a field), using only
// values that really occur in these rows.
function detectFilters(text, rows) {
  const filters = [];
  const valuesOf = (name) => new Set(rows.map((r) => fieldValue(r.text, name)).filter(Boolean));

  const results = valuesOf('Result');
  if (results.size && RESULT_CONTEXT.test(text)) {
    const want = new Set();
    for (const v of results) {
      const re = RESULT_WORDS_FOR[v] || new RegExp(`\\b${escapeRe(v)}\\b`, 'i');
      if (re.test(text)) want.add(v);
    }
    if (MISMATCH_WORDS.test(text)) for (const v of results) if (v !== 'Pass') want.add(v);
    if (want.size && want.size < results.size) filters.push({ field: 'Result', values: want });
  }

  const priorities = valuesOf('Priority'); // High/Medium/Low for test cases, P0–P4 for scenarios
  const wantP = new Set([...priorities].filter((v) => new RegExp(`\\b${escapeRe(v)}\\b`, 'i').test(text)));
  if (wantP.size && wantP.size < priorities.size) filters.push({ field: 'Priority', values: wantP });

  return filters;
}
const describeFilters = (filters) =>
  filters.map((f) => `${f.field} = ${[...f.values].join(' or ')}`).join(' and ');

async function retrieve(query, wantsList, text = query, own = '') {
  const top = await search(query);
  if (!wantsList || !top.length) return { chunks: top, listOf: null };

  const sources = await pickListSources(text, top, own);
  if (!sources.length) {
    // No table fits (e.g. "payment test cases": there are none). Add the best exact-word
    // matches too, so a rare word that only appears in one row (TS_024 "Recurring
    // Payments") is still seen, and the answer can say what DOES exist.
    const seen = new Set(top.map((c) => c.id));
    const wordHits = (await search(query, KEYWORD_EXTRAS, 'keyword')).filter((c) => c.keyword > 0 && !seen.has(c.id));
    return { chunks: [...top, ...wordHits], listOf: null };
  }
  const rows =(await Promise.all(sources.map(chunksFromSource))).flat();
  const filters = detectFilters(text, rows);
  if (!filters.length && rows.length <= top.length) return { chunks: top, listOf: null };

  const matched = filters.length
    ? rows.filter((r) => filters.every((f) => f.values.has(fieldValue(r.text, f.field))))
    : rows;

  // Keep the search scores for rows that were also in the top results, and add the
  // top results from OTHER documents (e.g. the overview) as extra context.
  const scored = new Map(top.map((c) => [c.id, c]));
  const sent = matched.slice(0, LIST_MAX).map((c) => scored.get(c.id) || c);
  const extras = top.filter((c) => !sources.includes(c.source));
  return {
    chunks: [...sent, ...extras],
    // Exact counts cover ALL rows of the chosen files (so "18 of 23 passed" is still
    // known after filtering), but never the extra context from other documents.
    summaryRows: rows,
    listOf: {
      source: sources.join(' + '),
      total: rows.length,
      matched: matched.length,
      sent: sent.length,
      extras: extras.length,
      filters: filters.length ? describeFilters(filters) : null,
    },
  };
}

// Count rows by their Result and Priority values in code. LLMs can miscount when
// scanning many rows, so for full lists we hand Claude exact numbers and IDs
// instead of asking it to count. Includes Result x Priority (e.g. "Fail + High").
const SUMMARY_FIELDS = ['Result', 'Priority'];

function resultSummary(chunks) {
  const field = fieldValue;
  const groups = new Map();
  const add = (key, id) => {
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(id);
  };
  const multiFile = new Set(chunks.map((c) => c.source)).size > 1;
  for (const c of chunks) {
    const id = c.id.split('#')[1];
    const values = SUMMARY_FIELDS.map((f) => [f, field(c.text, f)]).filter(([, v]) => v);
    const keys = values.map(([f, v]) => `${f} ${v}`);
    if (values.length === 2) keys.push(`Result ${values[0][1]} + Priority ${values[1][1]}`);
    for (const key of keys) {
      add(multiFile ? `ALL FILES · ${key}` : key, id);
      // When several files are listed, also count per file, so per-sheet numbers are exact too
      if (multiFile) add(`${c.source} · ${key}`, id);
    }
  }
  if (!groups.size) return '';
  const lines = [...groups].map(([key, ids]) => `- ${key}: ${ids.length} (${ids.join(', ')})`);
  return `<result_summary note="Computed exactly by code from the Result and Priority columns of every row below. Use these counts and IDs.">\n${lines.join('\n')}\n</result_summary>\n\n`;
}

// Check test case / scenario IDs named in the question against the whole index, in
// code. "Give me TC_LF_099" then gets a definite "does not exist" instead of a guess.
const ID_PATTERN = /\b(?:TC|TS)_(?:[A-Z]+_)?\d+\b/gi;

async function idCheck(text) {
  const asked = [...new Set((text.match(ID_PATTERN) || []).map((s) => s.toUpperCase()))];
  if (!asked.length) return '';
  const known = new Map(); // ID -> source file
  for (const s of await listSources()) {
    for (const c of await chunksFromSource(s)) known.set(c.id.split('#')[1].toUpperCase(), s);
  }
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

// Short test case IDs without the module part: "tc 001", "TC-1", "test case 5".
// "tc 001" fits TC_LF_001 (Login), TC_RF_001 (Register) and TC_LG_001 (Logout), so the code
// finds them ALL instead of letting search pick one sheet.
// (Scenario IDs have no module part, so "ts 2" is simply TS_002: see normalizeIds.)
const SHORT_ID = /\b(tc|test\s*case)[\s_#-]*(\d{1,4})\b/gi;

async function expandShortIds(text) {
  const asked = [...text.matchAll(SHORT_ID)];
  if (!asked.length) return [];
  const rows = (await Promise.all((await listSources()).map(chunksFromSource))).flat();
  return asked.map(([phrase, , num]) => {
    const matches = rows.filter((c) => {
      const key = c.id.split('#')[1].toUpperCase();
      return key.startsWith('TC_') && Number(key.match(/(\d+)$/)?.[1]) === Number(num);
    });
    return { phrase, number: num, rows: matches };
  });
}

// IDs typed loosely: "tc rg oo1", "tc-lf-1", "TC LF 001" -> TC_RG_001, TC_LF_001, TC_LF_001.
// The letter "o" in the number is read as zero. Common short words are not module codes.
const LOOSE_ID = /\b(tc|ts)[\s_-]*([a-z]{2,3})[\s_-]*([0-9o]*\d[0-9o]*)\b/gi;
const NOT_MODULE_CODES = new Set(['and', 'for', 'the', 'all', 'of', 'in', 'to', 'is', 'are', 'id', 'no', 'nr', 'num']);

// Scenario IDs typed loosely: "ts 2", "ts-02", "scenario 12" -> TS_002, TS_002, TS_012
const LOOSE_SCENARIO_ID = /\b(?:ts|scenario)[\s_#-]*(\d{1,3})\b/gi;

function normalizeIds(text) {
  return text
    .replace(LOOSE_ID, (whole, kind, code, num) => {
      if (NOT_MODULE_CODES.has(code.toLowerCase())) return whole;
      const digits = num.replace(/o/gi, '0');
      return `${kind.toUpperCase()}_${code.toUpperCase()}_${digits.padStart(3, '0')}`;
    })
    .replace(LOOSE_SCENARIO_ID, (whole, num) => `TS_${num.padStart(3, '0')}`);
}

const moduleName = (source) => {
  const w = nameWords(source).join(' ');
  return w ? w[0].toUpperCase() + w.slice(1) : source;
};
const rowTitle = (c) => fieldValue(c.text, 'Test Case Title') || fieldValue(c.text, 'Test Scenario Description') || '';

// For an ID that doesn't exist: the closest real ones. Same number in other modules
// first (ranked by how many letters of the module code match), then the nearest
// numbers with the same prefix. "TC_RG_001" -> TC_RF_001 (Register), TC_LG_001 (Logout)...
async function suggestIds(id, max = 3) {
  const [, kind, code, num] = id.toUpperCase().match(/^(TC|TS)_(?:([A-Z]+)_)?(\d+)$/) || [];
  if (!kind) return [];
  const rows = (await Promise.all((await listSources()).map(chunksFromSource))).flat();
  const parse = (c) => c.id.split('#')[1].toUpperCase().match(/^(TC|TS)_(?:([A-Z]+)_)?(\d+)$/) || [];
  const likeness = (a = '', b = '') => [...a].filter((ch, i) => b[i] === ch).length * 2 + [...a].filter((ch) => b.includes(ch)).length;
  // "RG" reads like an abbreviation of "Register": its letters appear in that order
  const abbreviates = (a = '', name = '') => new RegExp(a.split('').join('.*'), 'i').test(name);
  const scored = rows.map((c) => {
    const [, k, cd = '', n] = parse(c);
    if (k !== kind) return null;
    if (Number(n) === Number(num) && cd !== (code || '')) {
      return { c, score: 100 + likeness(code, cd) + (abbreviates(code, moduleName(c.source)) ? 10 : 0) };
    }
    if (cd === (code || '')) return { c, score: 50 - Math.abs(Number(n) - Number(num)) };
    return null;
  }).filter(Boolean);
  return scored.sort((a, b) => b.score - a.score).slice(0, max).map((s) => s.c);
}

// "TC_RG_001", "give me tc rg oo1", "show TC_LF_099 details": only an ID lookup, nothing else asked.
const LOOKUP_FILLER = /\b(give|me|show|find|get|open|display|tell|what|is|are|the|a|an|details?|info(rmation)?|of|for|about|test|cases?|tc|steps?|please|pls|id|ids)\b|[?.!,:]/gi;
const isLookupOnly = (text) => !text.replace(ID_PATTERN, ' ').replace(LOOKUP_FILLER, ' ').trim();

async function notFoundReply(missing) {
  // ID prefix -> module, e.g. TC_LF_ -> Login (overview sections etc. have no ID)
  const prefixModule = new Map();
  const prefixIds = new Map(); // prefix -> its IDs, for the range ("TC_LF_001 to TC_LF_023")
  for (const c of (await Promise.all((await listSources()).map(chunksFromSource))).flat()) {
    const key = c.id.split('#')[1].toUpperCase();
    if (!/^(TC|TS)_/.test(key)) continue;
    const prefix = key.replace(/\d+$/, '');
    prefixModule.set(prefix, moduleName(c.source));
    prefixIds.set(prefix, [...(prefixIds.get(prefix) || []), key]);
  }
  const what = (prefix) => (prefix.startsWith('TS') ? 'scenario' : `${prefixModule.get(prefix)} test case`);
  const parts = [];
  for (const id of missing) {
    const prefix = id.replace(/\d+$/, '');
    const range = (prefixIds.get(prefix) || []).sort();
    const why = prefixModule.has(prefix)
      ? `There is no ${what(prefix)} with that number: they run from ${range[0]} to ${range.at(-1)} (${range.length} in total).`
      : `No IDs start with **${prefix}**. The IDs in your documents start with: `
        + [...prefixModule].map(([p, m]) => `${p} (${m})`).join(', ') + '.';
    const suggestions = await suggestIds(id);
    parts.push(`**${id} was not found** in your documents. ${why}`
      + (suggestions.length
        ? `\n\nDid you mean:\n${suggestions.map((c) => `- **${c.id.split('#')[1]}** (${moduleName(c.source)}): ${rowTitle(c)}`).join('\n')}`
        : ''));
  }
  return { text: parts.join('\n\n'), sources: (await Promise.all(missing.map((id) => suggestIds(id)))).flat() };
}

function buildPrompt(question, chunks, listOf, summaryRows = [], ids = '') {
  const docs = chunks
    .map((c) => `<document id="${c.id}">\n${c.text}\n</document>`)
    .join('\n');
  const summary = listOf ? resultSummary(summaryRows) : '';
  const extra = listOf?.extras ? ` Plus ${listOf.extras} related excerpts from other documents.` : '';
  let note = 'These are the most relevant excerpts, not the complete documents.';
  if (listOf?.filters) {
    note = listOf.matched === 0
      ? `Filtered by code: NO rows of ${listOf.source} have ${listOf.filters} (checked all ${listOf.total} rows).${extra}`
      : `Filtered by code: these are ALL ${listOf.matched} rows of ${listOf.source} with ${listOf.filters} `
        + `(the COMPLETE set of matching rows, out of ${listOf.total}). Rows that do not match were left out on purpose.${extra}`;
  } else if (listOf) {
    note = listOf.sent === listOf.total
      ? `These are ALL ${listOf.total} rows of ${listOf.source} (the COMPLETE set).${extra}`
      : `These are the first ${listOf.sent} of ${listOf.total} rows of ${listOf.source}.${extra}`;
  }
  return `${ids}${summary}<documents note="${note}">\n${docs}\n</documents>\n\nQuestion: ${question}`;
}

// Streams the answer. onText(textPiece) is called as the model writes.
// history: earlier turns [{ question, answer }], oldest first.
// Returns { answer, sources, searchQuery, listOf }.
// onStatus(text) reports progress ("Searching your documents…") before the answer starts.
export async function ask(question, onText = () => {}, history = [], onStatus = () => {}) {
  // "test", "hi", "ok"...: not a question. Answer here, without searching or an AI call.
  if (NOT_A_QUESTION.test(question)) {
    onText(NOT_A_QUESTION_REPLY);
    return { answer: NOT_A_QUESTION_REPLY, searchQuery: question, listOf: null, usage: { input: 0, output: 0 }, sources: [] };
  }
  // "tc rg oo1" -> "TC_RG_001", so every later step sees a proper ID
  question = normalizeIds(question);
  // Only asking for IDs that don't exist: answer here with suggestions. No guessing
  // by the AI (it might show a similar test case as if it were the one asked for).
  const askedIds = [...new Set((question.match(ID_PATTERN) || []).map((s) => s.toUpperCase()))];
  if (askedIds.length && isLookupOnly(question)) {
    const knownIds = new Set((await Promise.all((await listSources()).map(chunksFromSource))).flat()
      .map((c) => c.id.split('#')[1].toUpperCase()));
    const missing = askedIds.filter((id) => !knownIds.has(id));
    if (missing.length === askedIds.length) {
      const reply = await notFoundReply(missing);
      onText(reply.text);
      return {
        answer: reply.text, searchQuery: question, listOf: null, usage: { input: 0, output: 0 },
        sources: reply.sources.map((s) => ({ id: s.id, source: s.source, similarity: null, keyword: null, text: s.text })),
      };
    }
  }
  const recent = history.slice(-HISTORY_TURNS);
  const shortIds = await expandShortIds(question);
  const shortRows = [...new Map(shortIds.flatMap((s) => s.rows).map((c) => [c.id, c])).values()];
  let searchQuery;
  let retrieved;
  if (shortRows.length) {
    // "give me tc 001": send exactly the matching rows from every sheet. No rewrite,
    // so an earlier question about one module can't narrow it to that module.
    const fullIds = shortRows.map((c) => c.id.split('#')[1]);
    searchQuery = `${question} (${fullIds.join(', ')})`;
    onStatus('Searching your documents…');
    const sources = [...new Set(shortRows.map((c) => c.source))];
    retrieved = {
      chunks: shortRows,
      summaryRows: shortRows,
      listOf: {
        source: sources.join(' + '),
        total: shortRows.length,
        matched: shortRows.length,
        sent: shortRows.length,
        extras: 0,
        filters: `ID number ${shortIds.map((s) => s.number).join(' / ')} (${fullIds.join(', ')}); the user did not say which module, so show every one`,
      },
    };
  } else {
    // A question that names its own module and doesn't point back ("them", "those",
    // "only") is already complete: rewriting it could only add mistakes.
    const selfContained = (await namedTables(question)).length > 0 && !REFERS_BACK.test(question);
    if (recent.length && !selfContained) onStatus('Understanding your follow-up question…');
    searchQuery = selfContained ? question : await standaloneQuestion(question, recent);
    const wantsList = LIST_INTENT.test(question) || LIST_INTENT.test(searchQuery);
    onStatus('Searching your documents…');
    retrieved = await retrieve(searchQuery, wantsList, `${question} ${searchQuery}`, question);
  }
  const { chunks, listOf, summaryRows } = retrieved;
  // Short IDs that match nothing ("tc 099") get a definite note too
  const missingShort = shortIds.filter((s) => !s.rows.length)
    .map((s) => `- "${s.phrase}": no test case or scenario ID ends with the number ${s.number}.`);
  onStatus(listOf?.filters
    ? `Found ${listOf.matched} of ${listOf.total} rows with ${listOf.filters}…`
    : listOf
      ? `Reading all ${listOf.sent} rows of ${listOf.source}…`
      : `Reading the ${chunks.length} most relevant excerpts…`);

  const messages = [
    ...recent.flatMap((h) => [
      { role: 'user', content: h.question },
      { role: 'assistant', content: h.answer },
    ]),
    { role: 'user', content: buildPrompt(searchQuery, chunks, listOf, summaryRows,
      (await idCheck(`${question} ${searchQuery}`))
      + (missingShort.length ? `<id_check note="Checked by code. This is definite.">\n${missingShort.join('\n')}\n</id_check>\n\n` : '')) },
  ];

  const result = await streamText({
    system: SYSTEM_PROMPT,
    messages,
    maxTokens: 16000,
    // Simple Q&A: low effort is fast and cheap. List questions reason over many rows
    // (filtering, counting, comparing), so they get a bit more thinking.
    effort: listOf ? 'medium' : 'low',
    onText,
  });

  let answer = result.text;
  if (result.refused) {
    const msg = `\n[${providerName()} declined to answer this question.]`;
    answer += msg;
    onText(msg);
  }

  const round = (v, d) => (v == null ? null : Number(v.toFixed(d)));
  return {
    answer,
    searchQuery,
    listOf,
    usage: result.usage, // tokens for the answer call
    sources: chunks.map((s) => ({
      id: s.id, source: s.source, similarity: round(s.similarity, 3), keyword: round(s.keyword, 2), text: s.text,
    })),
  };
}

// Internal helpers, exported for the unit tests in tests/unit.
export { REFERS_BACK, LIST_INTENT, ALL_SOURCES_INTENT, ALL_TEST_CASES, NOT_A_QUESTION, expandShortIds, normalizeIds, suggestIds, isLookupOnly, detectFilters, describeFilters, resultSummary, pickListSources, idCheck, buildPrompt };
