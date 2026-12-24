// STEP 5 of RAG: GENERATE. ask() turns a question into an answer:
//   1. Answered in code, no AI call: greetings ("test", "hi") and IDs that don't exist.
//   2. IDs are cleaned up ("tc rg oo1" -> TC_RG_001); "tc 001" finds that row in every sheet.
//   3. Follow-ups ("only the failed ones") are rewritten into a full question.
//   4. Search. List questions ("all", "give login test cases", "which failed") get every
//      matching row of the right sheet(s), filtered by result/priority/type in code.
//   5. The AI (Claude or Gemini, see llm.js) answers from those rows only and cites them.
// Nothing here is tied to one project: column roles, test case sheets and ID styles come
// from the data (see layout.js), so any sheets put in docs/ work.
// The steps live in their own files: intent.js (what the question asks for), ids.js (IDs),
// list-mode.js (picking sheets and filtering rows) and prompt.js (what the AI is told).
import { complete, streamText, providerName } from './llm.js';
import { getLayout } from './layout.js';
import { loadExamples } from './examples.js';
import { ALL_SOURCES_INTENT, ALL_TEST_CASES, REFERS_BACK, LIST_INTENT, NOT_A_QUESTION, isFilterOnly } from './intent.js';
import { SYSTEM_PROMPT, REWRITE_PROMPT, buildPrompt, resultSummary } from './prompt.js';
import { namedTables, pickListSources, detectFilters, describeFilters, retrieve } from './list-mode.js';
import {
  idCheck, expandShortIds, NUMBERED_ID, numberedIds, numberedNotFound, normalizeIds, suggestIds,
  LOOKUP_FILLER, isLookupOnly, notFoundReply,
} from './ids.js';
import { keyOf, allRows } from './rows.js';

const HISTORY_TURNS = 3; // earlier question/answer pairs kept for follow-ups

// Greetings, test pings and one-word replies: answered in code with example questions
async function notAQuestionReply() {
  const examples = (await loadExamples()).questions.slice(0, 4).map((q) => `- *${q}*`).join('\n');
  return `Hi! I answer questions about your QA documents. Try for example:\n${examples}`;
}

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

// ---- Answer -----------------------------------------------------------------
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
  // an unclear question. Allows one stray word ("1.5 test csae"). Also when no document at
  // all numbers its rows this way.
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
    // Only when some sheet is numbered like this: otherwise "2.5" in a longer question
    // ("which tests wait 2.5 seconds") is a value, not an ID
    .concat(numberedMissing.some((n) => n.anyNumbered) ? [await numberedNotFound(numberedMissing)] : []);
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
export { notAQuestionReply, numberedIds, numberedNotFound, isFilterOnly, REFERS_BACK, LIST_INTENT, ALL_SOURCES_INTENT, ALL_TEST_CASES, NOT_A_QUESTION, expandShortIds, normalizeIds, suggestIds, isLookupOnly, detectFilters, describeFilters, resultSummary, pickListSources, idCheck, notFoundReply };
