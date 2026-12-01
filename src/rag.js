// STEP 5 of RAG: GENERATE — give Claude the retrieved chunks and the question.
//
// Claude only sees the chunks we found, so it answers from YOUR documents,
// and we ask it to cite the chunk ids it used.
//
// Two extra steps make it behave like a real chat:
//   A. FOLLOW-UPS: "i want all test cases" after a question about login only makes
//      sense with the conversation. Claude first rewrites it into a standalone
//      question ("List all login page test cases") which is then used for search.
//   B. LIST QUESTIONS: "give me / list / all ..." needs EVERY matching row, not just
//      the top TOP_K chunks. We find the document the question is about and send
//      all of its chunks (up to LIST_MAX).
import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';
import { search, chunksFromSource, listSources } from './vector-store.js';

const client = new Anthropic(); // reads ANTHROPIC_API_KEY from .env

const LIST_MAX = 100;     // most chunks sent for a "list all" question (all 61 test cases fit)
// "from all the sheets", "across modules", "overall", "in total" -> every table file, not one
const ALL_SOURCES_INTENT = new RegExp('\\b(' + [
  '(all|every|each|both)\\s+(of\\s+)?(the\\s+)?(sheets?|tabs?|modules?|files?|documents?|areas?|sections?|features?)',
  'all\\s+(the\\s+)?test\\s*cases', 'across', 'overall', 'in\\s+total', 'altogether', 'everything', 'whole\\s+(document|sheet|project)',
].join('|') + ')\\b', 'i');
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
- Never ask the user to share or upload files. If something is missing, say what is missing and suggest a more specific question.
- When listing test cases or bugs, use their ids exactly as written.
- If a <result_summary> is given, its counts and IDs are exact: list every test case it names for the result asked about (e.g. all "Fail" IDs in the table) and use its numbers.
- Format with Markdown. Use a table when listing several test cases (columns such as ID, Title, Expected Result).
- Keep answers practical; earlier messages in the conversation are context for follow-up questions.`;

const REWRITE_PROMPT = `Rewrite the user's latest message as one standalone search question about QA documents, using the conversation for missing context (topic, module, test case IDs).
If the latest message is already standalone or starts a new topic, return it unchanged.
Reply with only the question.`;

// A. Turn a follow-up into a standalone question (only when there is history).
async function standaloneQuestion(question, history) {
  if (!history.length) return question;
  const convo = history
    .map((h) => `User: ${h.question}\nAssistant: ${h.answer.slice(0, 500)}`)
    .join('\n\n');
  const msg = await client.messages.create({
    model: config.claudeModel,
    max_tokens: 300,
    output_config: { effort: 'low' },
    system: REWRITE_PROMPT,
    messages: [{ role: 'user', content: `<conversation>\n${convo}\n</conversation>\n\nLatest message: ${question}` }],
  });
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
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

  const votes = new Map();
  top.forEach((c, i) => {
    if (c.source.endsWith('.csv')) votes.set(c.source, (votes.get(c.source) || 0) + (top.length - i));
  });
  const best = [...votes].sort((a, b) => b[1] - a[1])[0];
  return best ? [best[0]] : [];
}

// text = the user's words + the rewritten question (used to spot file names).
async function retrieve(query, wantsList, text = query) {
  const top = await search(query);
  if (!wantsList || !top.length) return { chunks: top, listOf: null };

  const sources = await pickListSources(text, top);
  const rows = (await Promise.all(sources.map(chunksFromSource))).flat();
  if (rows.length <= top.length) return { chunks: top, listOf: null };

  // Keep the search scores for rows that were also in the top results, and add the
  // top results from OTHER documents (e.g. the overview) as extra context.
  const scored = new Map(top.map((c) => [c.id, c]));
  const sent = rows.slice(0, LIST_MAX).map((c) => scored.get(c.id) || c);
  const extras = top.filter((c) => !sources.includes(c.source));
  return {
    chunks: [...sent, ...extras],
    summaryRows: sent, // exact counts cover ONLY the listed rows, not the extra context
    listOf: { source: sources.join(' + '), total: rows.length, sent: sent.length, extras: extras.length },
  };
}

// Count rows by their Result and Priority values in code. LLMs can miscount when
// scanning many rows, so for full lists we hand Claude exact numbers and IDs
// instead of asking it to count. Includes Result x Priority (e.g. "Fail + High").
const SUMMARY_FIELDS = ['Result', 'Priority'];

function resultSummary(chunks) {
  const field = (text, name) => (text.match(new RegExp(`^${name}: *(.+)$`, 'm')) || [])[1]?.trim();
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
  const note = listOf
    ? (listOf.sent === listOf.total
        ? `These are ALL ${listOf.total} rows of ${listOf.source} (the COMPLETE set).${extra}`
        : `These are the first ${listOf.sent} of ${listOf.total} rows of ${listOf.source}.${extra}`)
    : 'These are the most relevant excerpts, not the complete documents.';
  return `${ids}${summary}<documents note="${note}">\n${docs}\n</documents>\n\nQuestion: ${question}`;
}

// Streams the answer. onText(textPiece) is called as Claude writes.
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
  onStatus(listOf
    ? `Reading all ${listOf.sent} rows of ${listOf.source}…`
    : `Reading the ${chunks.length} most relevant excerpts…`);

  const messages = [
    ...recent.flatMap((h) => [
      { role: 'user', content: h.question },
      { role: 'assistant', content: h.answer },
    ]),
    { role: 'user', content: buildPrompt(searchQuery, chunks, listOf, summaryRows, await idCheck(`${question} ${searchQuery}`)) },
  ];

  const stream = client.beta.messages.stream({
    model: config.claudeModel,
    max_tokens: 16000,
    // Simple Q&A: low effort is fast and cheap. List questions reason over many rows
    // (filtering, counting, comparing), so they get a bit more thinking.
    output_config: { effort: listOf ? 'medium' : 'low' },
    // If the main model declines a request, the API retries on a fallback model automatically.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM_PROMPT,
    messages,
  });

  let answer = '';
  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      answer += event.delta.text;
      onText(event.delta.text);
    }
  }

  const final = await stream.finalMessage();
  if (final.stop_reason === 'refusal') {
    const msg = '\n[Claude declined to answer this question.]';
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
