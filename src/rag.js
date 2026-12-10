// STEP 5 of RAG: GENERATE. ask() turns a question into an answer:
//   1. Answered in code, no AI call: greetings ("test", "hi") and IDs that don't exist.
//   2. IDs are cleaned up ("tc rg oo1" -> TC_RG_001); "tc 001" finds that row in every sheet.
//   3. Follow-ups ("only the failed ones") are rewritten into a full question.
//   4. Search. List questions ("all", "give login test cases", "which failed") get every
//      matching row of the right sheet(s), filtered by result/priority/type in code.
//   5. The AI (Claude or Gemini, see llm.js) answers from those rows only and cites them.
// Nothing here is tied to one project: column roles, test case sheets and ID styles come
// from the data (see layout.js), so any sheets put in docs/ work.
import { complete, streamText, providerName } from './llm.js';
import { search, chunksFromSource, listSources, withScope } from './vector-store.js';
import { getLayout, describeTables, parseId } from './layout.js';
import { loadExamples } from './examples.js';

const KEYWORD_EXTRAS = 3; // exact-word matches added when a list question fits no sheet
const LIST_MAX = 200;    // most rows sent for one list question (a whole 100+ row sheet fits)
const HISTORY_TURNS = 3; // earlier question/answer pairs kept for follow-ups

// ---- What the question asks for ---------------------------------------------
// "from all the sheets", "across modules", "overall", "in total" -> every sheet
const ALL_SOURCES_INTENT = new RegExp('\\b(' + [
  '(all|every|each|both)\\s+(of\\s+)?(the\\s+)?(sheets?|tabs?|modules?|files?|documents?|areas?|sections?|features?)',
  'across', 'overall', 'in\\s+total', 'altogether', 'everything', 'whole\\s+(document|sheet|project)',
].join('|') + ')\\b', 'i');
// "all (positive) test cases": every test case sheet, unless one is named ("all login test cases")
const ALL_TEST_CASES = /\ball\s+(of\s+)?(the\s+)?([a-z-]+\s+){0,2}(test\s*cases?|tests)\b/i;
// Result/status words: only sheets with a result column can answer these
const RESULT_WORDS = /\b(fail(ed|ing|s)?|pass(ed|ing|es)?|blocked|status|results?|mismatch(ed|es)?|match(ed|es|ing)?|differ|executed|priority|priorities)\b/i;
// Follow-ups that need the earlier conversation: "only the failed ones", "what about
// register?", or just one or two words ("login only")
const REFERS_BACK = /\b(them|those|these|it|its|that|this|they|their|ones?|more|also|only|same|other|another|again|instead|rest|previous|above|earlier)\b|^\s*(and|or|but|what about|how about|same for|for|in)\b|^\s*\S+(\s+\S+)?\s*\??\s*$/i;
// List questions need EVERY matching row, not just the TOP_K closest chunks: lists,
// counts ("how many") and result checks ("failed", "not matched"), which compare all rows.
const LIST_INTENT = new RegExp('\\b(' + [
  'all', 'every', 'each', 'list', 'entire', 'complete', 'full', 'whole', 'how many', 'give me', 'show me',
  // "give login test cases": a verb + plural asks for several, without "all" or "me"
  '(give|show|get|display|provide|fetch|send|need|want)\\b[^.?!]*\\b(test\\s*cases|tests|scenarios|cases)',
  // "negative test cases": a kind of test case means every one of that kind
  '(positive|negative)\\s+(test\\s*cases?|tests|cases?)',
  'fail(ed|ing|s)?', 'pass(ed|ing|es)?', 'blocked',
  // ...but not "status code" or "expected result", which ask about one test's details
  'status(?!\\s*codes?)', '(?<!expected\\s)results?', 'priority', 'priorities', 'high', 'medium', 'low',
  'mismatch(ed|es)?', '(not|n.t|un)\\s*match(ed|es|ing)?', 'match(ed|es|ing)?', 'differ(s|ent|ence)?', 'compare[ds]?',
].join('|') + ')\\b', 'i');

// Greetings, test pings and one-word replies: answered in code with example questions
const NOT_A_QUESTION = new RegExp('^\\s*(' + [
  'test(ing)?', 'hi+', 'hello', 'hey', 'yo', 'ok(ay)?', 'k', 'thanks?', 'thank you', 'thx', 'yes', 'no', 'cool',
  'good( morning| afternoon| evening)?', 'bye', 'hmm+', '\\?+', '\\.+',
].join('|') + ')[\\s!.?]*$', 'i');
async function notAQuestionReply() {
  const examples = (await loadExamples()).slice(0, 4).map((q) => `- *${q}*`).join('\n');
  return `Hi! I answer questions about your QA documents. Try for example:\n${examples}`;
}

const SYSTEM_PROMPT = `You are QAsk, an assistant for a software QA team.
Answer questions using ONLY the document excerpts provided inside <documents>.
Rules:
- Cite the excerpts you used inline with their document id in brackets, e.g. [login-tests.csv#TC_001].
- If the excerpts do not contain the answer, say so plainly. Do not invent requirements, test cases or bug ids.
- If <documents> says it is the COMPLETE set of rows from a file, include every matching row in your answer, not a sample.
- Never ask the user to share, upload, paste or provide files, excerpts or documents. If something is missing, say what is missing and what the documents DO contain about it (e.g. a planned scenario), then stop.
- When listing test cases or bugs, use their ids exactly as written.
- If <id_check> says an ID does NOT exist, say clearly that it was not found and offer the closest real IDs it lists. Never show another test case as if it were the one asked for.
- If a <result_summary> is given, its counts and IDs are exact: list every test case it names for the result asked about (e.g. all "Fail" IDs in the table) and use its numbers.
- "Positive" test cases check valid input and the normal successful flow; "negative" ones check invalid input, errors, limits or security. Use a type column when a row has one. Only if no column says which it is, decide from each test case's title, steps and expected result, include every row that fits, and say that you classified them that way.
- Format with Markdown. Use a table when listing several test cases (columns such as ID, Title, Expected Result). Put every table row on its own line, and keep each cell on one line (join steps with "<br>"). If the table has a column for citations, call it "Source" (never put a citation in a header). When listing failed, blocked or mismatched test cases, always add an Actual Result column (or the sheet's equivalent): what went wrong is the point of the question.
- If the message is not a clear question or request about the documents (a single vague word, a greeting, random text), do not list document content: say briefly that you need a question and give one or two example questions.
- Keep answers practical; earlier messages in the conversation are context for follow-up questions.`;

const REWRITE_PROMPT = `Rewrite the user's latest message as one standalone search question about QA documents, using the conversation for missing context (topic, module, test case IDs).
If the latest message is already standalone or starts a new topic, return it unchanged.
Carry over a module, page or IDs only when the latest message continues the previous request (e.g. "i want all of them", "only the failed ones", "what about register?").
If the latest message asks for a new kind of test case without naming a module (e.g. "give all positive test cases", "list all negative tests"), it means across ALL modules: do not add a module, page, scenario or IDs from earlier messages.
Keep every test case or scenario ID exactly as the user wrote it. Never correct, complete or replace an ID (TC_RG_001 stays TC_RG_001).
Reply with only the question.`;

// ---- Follow-ups -------------------------------------------------------------
// "only the failed ones" -> "Which login test cases failed?" (only with history)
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

// ---- Which sheet(s) a list question is about --------------------------------
const stem = (w) => w.toLowerCase().replace(/s$/, '');
const keyOf = (chunk) => chunk.id.split('#')[1].toUpperCase();
const allRows = async () => (await Promise.all((await listSources()).map(chunksFromSource))).flat();
const bySource = (chunks) => {
  const map = new Map();
  for (const c of chunks) map.set(c.source, [...(map.get(c.source) || []), c]);
  return map;
};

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

// Words that say which rows, not which topic: "give me the medium priority test cases"
const FILTER_ONLY_WORDS = new RegExp('^(' + [
  'give', 'show', 'get', 'list', 'display', 'provide', 'fetch', 'find', 'send', 'need', 'want', 'please', 'can', 'you',
  'me', 'i', 'the', 'a', 'an', 'all', 'of', 'with', 'which', 'what', 'are', 'is', 'have', 'has', 'that', 'there',
  'test', 'tests', 'case', 'cases', 'testcases?', 'priority', 'priorities', 'high', 'medium', 'low', 'p[0-4]',
  'positive', 'negative', // the kind of test case (a type column, or decided by the AI)
  'lists?', 'every', 'my', 'our', 'documents?', 'docs?',
  'fail(ed|ing|s)?', 'pass(ed|ing|es)?', 'blocked', 'result', 'results', 'status', 'and', 'or', 'only', 'ones?',
].join('|') + ')$', 'i');
const isFilterOnly = (text) => (text.toLowerCase().match(/[a-z0-9]+/g) || []).every((w) => FILTER_ONLY_WORDS.test(w));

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

// Result values by meaning, whatever a sheet calls them ("Fail", "Failed", "KO", "Not run" …):
// [value looks like, question words for it]
const RESULT_KINDS = {
  fail: [/^(fail(ed|ure)?|ko|nok|not ok|error|defect)$/i, /\bfail(ed|ing|s|ures?)?\b/i],
  pass: [/^(pass(ed)?|ok|success(ful)?|done)$/i, /\bpass(ed|ing|es)?\b/i],
  blocked: [/^(blocked|not run|not executed|skipped|pending|untested|n\/?a)$/i, /\b(blocked|not\s+executed|not\s+run|skipped)\b/i],
};
const kindOf = (value) => Object.keys(RESULT_KINDS).find((k) => RESULT_KINDS[k][0].test(value.trim()));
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
      const kind = kindOf(v);
      if (kind && RESULT_KINDS[kind][1].test(text)) want.add(v);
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
  filters.map((f) => `${f.field} = ${[...f.values].join(' or ')}`).join(' and ');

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

  // Too many rows: send the ones closest to the question (in sheet order), not just the first
  let kept = matched;
  if (matched.length > LIST_MAX) {
    const rank = new Map((await search(query, LIST_MAX * 4)).map((c, i) => [c.id, i]));
    const best = new Set([...matched].sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity)).slice(0, LIST_MAX));
    kept = matched.filter((c) => best.has(c));
  }
  // Keep search scores where a row was also a top result; add top results from other documents
  const scored = new Map(top.map((c) => [c.id, c]));
  const sent = kept.map((c) => scored.get(c.id) || c);
  const extras = top.filter((c) => !sources.includes(c.source));
  return {
    chunks: [...sent, ...extras],
    // Counts cover ALL rows of the chosen sheets ("18 of 23 passed" survives filtering)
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

// ---- Exact counts -----------------------------------------------------------
// AI models miscount long lists, so the code counts the result, priority and type columns
// and result + priority (per sheet too), and hands the AI exact numbers and IDs.
const SUMMARY_ROLES = ['result', 'priority', 'type'];

function resultSummary(chunks, layout = describeTables(bySource(chunks))) {
  const groups = new Map();
  const add = (key, id) => {
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(id);
  };
  const multiFile = new Set(chunks.map((c) => c.source)).size > 1;
  for (const c of chunks) {
    const id = c.id.split('#')[1];
    const values = SUMMARY_ROLES.map((r) => [layout.label(r), layout.value(c, r)]).filter(([, v]) => v);
    const keys = values.map(([f, v]) => `${f} ${v}`);
    const [result, priority] = [layout.value(c, 'result'), layout.value(c, 'priority')];
    if (result && priority) keys.push(`${layout.label('result')} ${result} + ${layout.label('priority')} ${priority}`);
    for (const key of keys) {
      add(multiFile ? `ALL FILES · ${key}` : key, id);
      if (multiFile) add(`${c.source} · ${key}`, id);
    }
  }
  if (!groups.size) return '';
  const lines = [...groups].map(([key, ids]) => `- ${key}: ${ids.length} (${ids.join(', ')})`);
  return `<result_summary note="Computed exactly by code from the result, priority and type columns of every row below. Use these counts and IDs.">\n${lines.join('\n')}\n</result_summary>\n\n`;
}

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
// Not "HTTP 1.1", "version 2.0" or "1.2.3", and only when some sheet numbers its rows this way.
const NUMBERED_ID = /(?<![\w./])(\d{1,3}\.\d{1,3})(?!\w|\.\d)/g;
async function numberedIds(text) {
  const asked = [...text.matchAll(NUMBERED_ID)]
    .filter((m) => !/\b(https?|version|ver|v)\s*$/i.test(text.slice(0, m.index)))
    .map((m) => m[1]);
  if (!asked.length) return [];
  const everyRow = await withScope([], allRows); // all documents, not only the chat's choice
  const numbered = everyRow.filter((c) => /^\d+\.\d+/.test(keyOf(c)));
  if (!numbered.length) return [];
  const inScope = new Set(await listSources());
  return [...new Set(asked)].map((number) => {
    // "3.5 (2)": the second row numbered 3.5 in a sheet
    const same = numbered.filter((c) => keyOf(c) === number || keyOf(c).startsWith(`${number} (`));
    return {
      number,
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

// ---- Prompt and answer ------------------------------------------------------
// The note on <documents> tells the AI whether it sees ALL matching rows or a sample.
function buildPrompt(question, chunks, listOf, summaryRows = [], ids = '', layout) {
  const docs = chunks
    .map((c) => `<document id="${c.id}">\n${c.text}\n</document>`)
    .join('\n');
  const summary = listOf ? resultSummary(summaryRows, layout) : '';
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
      : `These are ${listOf.sent} of the ${listOf.total} rows of ${listOf.source} (the ones closest to the question; the rest were left out to keep the request small). Say that the list is not complete, and how many rows there are in total.${extra}`;
  }
  return `${ids}${summary}<documents note="${note}">\n${docs}\n</documents>\n\nQuestion: ${question}`;
}

// Answers a question, streaming it: onText(piece) as the AI writes, onStatus(text) for
// progress before that ("Searching your documents…"). history: [{ question, answer }].
// Returns { answer, searchQuery, listOf, sources }.
export async function ask(question, onText = () => {}, history = [], onStatus = () => {}, onRetry = () => {}) {
  if (NOT_A_QUESTION.test(question)) {
    const reply = await notAQuestionReply();
    onText(reply);
    return { answer: reply, searchQuery: question, listOf: null, sources: [] };
  }
  const layout = await getLayout();
  question = await normalizeIds(question); // "tc rg oo1" -> "TC_RG_001"
  // Only IDs that don't exist: reply in code, so the AI can't show a similar test case instead
  const askedIds = [...new Set((question.match(layout.idPattern()) || []).map((s) => s.toUpperCase()))];
  if (askedIds.length && await isLookupOnly(question)) {
    const knownIds = new Set((await allRows()).map(keyOf));
    const missing = askedIds.filter((id) => !knownIds.has(id));
    if (missing.length === askedIds.length) {
      const reply = await notFoundReply(missing);
      onText(reply.text);
      return {
        answer: reply.text, searchQuery: question, listOf: null,
        sources: reply.sources.map((s) => ({ id: s.id, source: s.source, similarity: null, keyword: null, text: s.text })),
      };
    }
  }
  // "1.5" that the chosen documents don't have: say so in code, instead of the AI calling it
  // an unclear question. Allows one stray word ("1.5 test csae").
  const numbered = await numberedIds(question);
  const numberedMissing = numbered.filter((n) => !n.rows.length);
  const leftover = question.replace(NUMBERED_ID, ' ').replace(LOOKUP_FILLER, ' ')
    .replace(/\b(number|no|num|nr|row|serial)\b|#/gi, ' ').trim().split(/\s+/).filter(Boolean);
  if (numbered.length && numberedMissing.length === numbered.length && !askedIds.length && leftover.length <= 1) {
    const text = await numberedNotFound(numberedMissing);
    onText(text);
    return { answer: text, searchQuery: question, listOf: null, sources: [] };
  }
  const recent = history.slice(-HISTORY_TURNS);
  const shortIds = [
    ...await expandShortIds(question),
    ...numbered.filter((n) => n.rows.length).map((n) => ({ phrase: n.number, number: n.number, rows: n.rows })),
  ];
  const shortRows = [...new Map(shortIds.flatMap((s) => s.rows).map((c) => [c.id, c])).values()];
  let searchQuery;
  let retrieved;
  if (shortRows.length) {
    // "tc 001": exactly the matching rows of every sheet. No rewrite, so an earlier
    // question about one module can't narrow it down.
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
    // Names its own module and doesn't point back: complete, so a rewrite could only add mistakes
    const selfContained = (await namedTables(question, layout)).length > 0 && !REFERS_BACK.test(question);
    if (recent.length && !selfContained) onStatus('Understanding your follow-up question…');
    searchQuery = selfContained ? question : await standaloneQuestion(question, recent);
    const wantsList = LIST_INTENT.test(question) || LIST_INTENT.test(searchQuery);
    onStatus('Searching your documents…');
    retrieved = await retrieve(searchQuery, wantsList, `${question} ${searchQuery}`, question);
  }
  const { chunks, listOf, summaryRows } = retrieved;
  // "tc 099" matches nothing: tell the AI so
  const missingShort = shortIds.filter((s) => !s.rows.length)
    .map((s) => `- "${s.phrase}": no test case or scenario ID ends with the number ${s.number}.`)
    .concat(numberedMissing.length ? [await numberedNotFound(numberedMissing)] : []);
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
      + (missingShort.length ? `<id_check note="Checked by code. This is definite.">\n${missingShort.join('\n')}\n</id_check>\n\n` : ''),
      layout) },
  ];

  const result = await streamText({
    system: SYSTEM_PROMPT,
    messages,
    maxTokens: 16000,
    // Low is fast and cheap; list questions compare many rows, so they think a bit more
    effort: listOf ? 'medium' : 'low',
    onText,
    onRetry,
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
    sources: chunks.map((s) => ({
      id: s.id, source: s.source, similarity: round(s.similarity, 3), keyword: round(s.keyword, 2), text: s.text,
    })),
  };
}

// Internal helpers, exported for tests/unit
export { numberedIds, numberedNotFound, isFilterOnly, REFERS_BACK, LIST_INTENT, ALL_SOURCES_INTENT, ALL_TEST_CASES, NOT_A_QUESTION, expandShortIds, normalizeIds, suggestIds, isLookupOnly, detectFilters, describeFilters, resultSummary, pickListSources, idCheck, notFoundReply };
