// What the AI is told: the system prompts, and the message holding the question with its
// document excerpts, exact counts (<result_summary>) and ID checks (<id_check>).
import { describeTables } from './layout.js';
import { bySource } from './rows.js';
import { resultText } from './results.js';

export const SYSTEM_PROMPT = `You are QAsk, an assistant for a software QA team.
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

export const REWRITE_PROMPT = `Rewrite the user's latest message as one standalone search question about QA documents, using the conversation for missing context (topic, module, test case IDs).
If the latest message is already standalone or starts a new topic, return it unchanged.
Carry over a module, page or IDs only when the latest message continues the previous request (e.g. "i want all of them", "only the failed ones", "what about register?").
If the latest message asks for a new kind of test case without naming a module (e.g. "give all positive test cases", "list all negative tests"), it means across ALL modules: do not add a module, page, scenario or IDs from earlier messages.
Keep every test case or scenario ID exactly as the user wrote it. Never correct, complete or replace an ID (TC_RG_001 stays TC_RG_001).
Reply with only the question.`;

// ---- Exact counts -----------------------------------------------------------
// AI models miscount long lists, so the code counts the result, priority and type columns
// and result + priority (per sheet too), and hands the AI exact numbers and IDs.
const SUMMARY_ROLES = ['result', 'priority', 'type'];

export function resultSummary(chunks, layout = describeTables(bySource(chunks))) {
  const groups = new Map();
  const add = (key, id) => {
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(id);
  };
  const multiFile = new Set(chunks.map((c) => c.source)).size > 1;
  for (const c of chunks) {
    const id = c.id.split('#')[1];
    const values = SUMMARY_ROLES.map((r) => [layout.label(r), resultText(layout.value(c, r))]).filter(([, v]) => v);
    const keys = values.map(([f, v]) => `${f} ${v}`);
    const [result, priority] = ['result', 'priority'].map((r) => resultText(layout.value(c, r))); // without notes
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

// The note on <documents> tells the AI whether it sees ALL matching rows or a sample.
export function buildPrompt(question, chunks, listOf, summaryRows = [], ids = '', layout) {
  const docs = chunks
    .map((c) => `<document id="${c.id}">\n${c.text}\n</document>`)
    .join('\n');
  const summary = listOf ? resultSummary(summaryRows, layout) : '';
  const extra = listOf?.extras ? ` Plus ${listOf.extras} related excerpts from other documents.` : '';
  const named = listOf?.named?.length
    ? ` ${listOf.named.join(', ')}, which the question names, ${listOf.named.length === 1 ? 'does' : 'do'} NOT match this filter; included below so you can see the real values.`
    : '';
  let note = 'These are the most relevant excerpts, not the complete documents.';
  if (listOf?.filters) {
    note = listOf.matched === 0
      ? `Filtered by code: NO rows of ${listOf.source} have ${listOf.filters} (checked all ${listOf.total} rows).${named}${extra}`
      : `Filtered by code: these are ALL ${listOf.matched} rows of ${listOf.source} with ${listOf.filters} `
        + `(the COMPLETE set of matching rows, out of ${listOf.total}). Rows that do not match were left out on purpose.${named}${extra}`;
  } else if (listOf) {
    note = listOf.sent === listOf.total
      ? `These are ALL ${listOf.total} rows of ${listOf.source} (the COMPLETE set).${extra}`
      : `These are ${listOf.sent} of the ${listOf.total} rows of ${listOf.source} (the ones closest to the question; the rest were left out to keep the request small). Say that the list is not complete, and how many rows there are in total.${extra}`;
  }
  return `${ids}${summary}<documents note="${note}">\n${docs}\n</documents>\n\nQuestion: ${question}`;
}
