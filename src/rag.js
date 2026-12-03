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
const HISTORY_TURNS = 3;  // previous question/answer pairs kept for follow-ups
// Questions that need EVERY row of a document, not just the closest few:
// lists ("all", "give me"), counts ("how many"), and result/status checks
// ("failed", "passed", "not matched", "differ"), which compare every row.
const LIST_INTENT = new RegExp('\\b(' + [
  'all', 'every', 'each', 'list', 'entire', 'complete', 'full', 'whole', 'how many', 'give me', 'show me',
  'fail(ed|ing|s)?', 'pass(ed|ing|es)?', 'blocked', 'status', 'results?', 'priority', 'priorities', 'high', 'medium', 'low',
  'mismatch(ed|es)?', '(not|n.t|un)\\s*match(ed|es|ing)?', 'match(ed|es|ing)?', 'differ(s|ent|ence)?', 'compare[ds]?',
].join('|') + ')\\b', 'i');

const SYSTEM_PROMPT = `You are TestDocs GPT, an assistant for a software QA team.
Answer questions using ONLY the document excerpts provided inside <documents>.
Rules:
- Cite the excerpts you used inline, like [opencart-login.csv#TC_LF_001].
- If the excerpts do not contain the answer, say so plainly. Do not invent requirements, test cases or bug ids.
- If <documents> says it is the COMPLETE set of rows from a file, include every matching row in your answer, not a sample.
- Never ask the user to share, upload, paste or provide files, excerpts or documents. If something is missing, say what is missing and what the documents DO contain about it (e.g. a planned scenario), then stop.
- When listing test cases or bugs, use their ids exactly as written.
- If a <result_summary> is given, its counts and IDs are exact: list every test case it names for the result asked about (e.g. all "Fail" IDs in the table) and use its numbers.
- "Positive" test cases check valid input and the normal successful flow; "negative" ones check invalid input, errors, limits or security. If no column says which it is, decide from each test case's title, steps and expected result, include every row that fits, and say that you classified them that way.
- Format with Markdown. Use a table when listing several test cases (columns such as ID, Title, Expected Result). When listing failed, blocked or mismatched test cases, always add an Actual Result column: what went wrong is the point of the question.
- Keep answers practical; earlier messages in the conversation are context for follow-up questions.`;

const REWRITE_PROMPT = `Rewrite the user's latest message as one standalone search question about QA documents, using the conversation for missing context (topic, module, test case IDs).
If the latest message is already standalone or starts a new topic, return it unchanged.
Carry over a module, page or IDs only when the latest message continues the previous request (e.g. "i want all of them", "only the failed ones", "what about register?").
If the latest message asks for a new kind of test case without naming a module (e.g. "give all positive test cases", "list all negative tests"), it means across ALL modules: do not add a module, page, scenario or IDs from earlier messages.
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

// Which table documents (CSV files, one row per chunk) is a list question about?
//  1. files whose name matches a word in the question ("login" -> opencart-login.csv)
//  2. otherwise the table file that most of the top search results come from
async function pickListSources(text, top) {
  const tables = (await listSources()).filter((s) => s.endsWith('.csv'));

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

  // 1a. IDs in the question ("TC_LF_099") -> the files whose rows use that ID prefix
  const prefixes = [...new Set((text.match(ID_PATTERN) || []).map((id) => id.toUpperCase().replace(/\d+$/, '')))];
  if (prefixes.length) {
    const byId = [];
    for (const s of tables) {
      const keys = (await chunksFromSource(s)).map((c) => c.id.split('#')[1].toUpperCase());
      if (keys.some((k) => prefixes.some((p) => k.startsWith(p)))) byId.push(s);
    }
    if (byId.length) return byId;
  }

  // 1b. files whose name matches a word in the question ("login" -> opencart-login.csv)
  const words = new Set((text.toLowerCase().match(/[a-z0-9]+/g) || []).map(stem));
  const named = tables.filter((s) => nameWords(s).some((w) => words.has(w)));
  if (named.length) return named;

  // Tables of test cases (rows with a "Test Case ID"), as opposed to e.g. the scenario list
  const caseTables = [];
  for (const s of tables) {
    if ((await chunksFromSource(s)).some((c) => /^Test Case ID:/m.test(c.text))) caseTables.push(s);
  }
  const aboutCases = /\btest\s*cases?\b|\btests\b/i.test(text) && !/\bscenarios?\b/i.test(text);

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

async function retrieve(query, wantsList, text = query) {
  const top = await search(query);
  if (!wantsList || !top.length) return { chunks: top, listOf: null };

  const sources = await pickListSources(text, top);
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
  const lines = asked.map((id) => {
    if (known.has(id)) return `- ${id}: exists in ${known.get(id)}.`;
    const prefix = id.replace(/\d+$/, '');
    const same = [...known.keys()].filter((k) => k.startsWith(prefix)).sort();
    return same.length
      ? `- ${id}: does NOT exist in any document. IDs with this prefix run from ${same[0]} to ${same.at(-1)} (${same.length} in total).`
      : `- ${id}: does NOT exist in any document, and no IDs start with ${prefix}.`;
  });
  return `<id_check note="Checked by code against every document. This is definite.">\n${lines.join('\n')}\n</id_check>\n\n`;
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
  const recent = history.slice(-HISTORY_TURNS);
  if (recent.length) onStatus('Understanding your follow-up question…');
  const searchQuery = await standaloneQuestion(question, recent);
  const wantsList = LIST_INTENT.test(question) || LIST_INTENT.test(searchQuery);
  onStatus('Searching your documents…');
  const { chunks, listOf, summaryRows } = await retrieve(searchQuery, wantsList, `${question} ${searchQuery}`);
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
    { role: 'user', content: buildPrompt(searchQuery, chunks, listOf, summaryRows, await idCheck(`${question} ${searchQuery}`)) },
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
export { LIST_INTENT, ALL_SOURCES_INTENT, ALL_TEST_CASES, detectFilters, describeFilters, resultSummary, pickListSources, idCheck, buildPrompt };
