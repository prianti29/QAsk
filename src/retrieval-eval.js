// Run with: npm run eval:retrieval
// Checks the R in RAG: did the right chunks come back? It never calls the AI, so it is free,
// takes seconds and gives the same scores every time. GitHub Actions runs it on every push.
//
// Labels in eval/questions.json, taken from the documents and never from the app's own output:
//   expectedChunks  the few chunks that hold the answer. Search must rank them near the top.
//   expectedRows    every row a list question must return ("which login test cases failed?").
// Questions without a label are skipped: made-up IDs and off-topic questions have no right
// chunk, and follow-ups are rewritten by the AI before the search.
//
// Two measurements:
//   1. Search ranking (expectedChunks): recall@K and MRR for each search mode.
//   2. Sent to the AI (all labels): did the app, list mode included, pass on every expected chunk?
import { config } from './config.js';
import { allCases, filesOf } from './eval-cases.js';
import { LIST_INTENT } from './intent.js';
import { retrieve } from './list-mode.js';
import { expandIds, mean, missing, recall, reciprocalRank } from './retrieval-metrics.js';
import { loadIndex, search, withScope } from './vector-store.js';

const K_VALUES = [3, 5];
const MAX_K = Math.max(...K_VALUES);
const MODES = ['vector', 'keyword', 'hybrid'];
// The run fails outside these. They sit just under the current scores: tighten them when the
// scores improve, and don't loosen them to make a change pass.
const MIN_RECALL = 0.98;
const MIN_MRR = 0.72;
const MAX_INCOMPLETE = 0;

const cases = allCases
  .filter((c) => c.expectedChunks || c.expectedRows)
  .map((c) => ({ ...c, expected: expandIds(c.expectedChunks || c.expectedRows) }));
const ranked = cases.filter((c) => c.expectedChunks);

// A label naming a chunk that isn't there would look like a search miss
const indexed = new Set((await loadIndex()).map((chunk) => chunk.id));
const unknown = cases.flatMap((c) => missing(c.expected, [...indexed]).map((id) => `${c.id}: ${id}`));
if (unknown.length) throw new Error(`Labels not in the index (run "npm run ingest", or fix eval/questions.json):\n${unknown.join('\n')}`);

const ids = (chunks) => chunks.map((chunk) => chunk.id);
const score = (n) => n.toFixed(2);
const listMisses = (misses) => misses.forEach(({ c, lost }) => console.log(`- ${c.id} "${c.question}": ${lost.join(', ')}`));

// ---- 1. Search ranking --------------------------------------------------------
console.log(`\nSearch ranking: ${ranked.length} questions${config.rerank ? ' (hybrid is re-ranked: RERANK=1)' : ''}\n`);
console.log(`| Search | ${K_VALUES.map((k) => `Recall@${k}`).join(' | ')} | MRR@${MAX_K} |`);
console.log(`|---|${K_VALUES.map(() => '---|').join('')}---|`);
const byMode = {};
for (const mode of MODES) {
  const found = [];
  for (const c of ranked) {
    found.push({ c, top: ids(await withScope(filesOf(c), () => search(c.question, MAX_K, mode))) });
  }
  byMode[mode] = {
    recall: Object.fromEntries(K_VALUES.map((k) => [k, mean(found.map(({ c, top }) => recall(c.expected, top.slice(0, k))))])),
    mrr: mean(found.map(({ c, top }) => reciprocalRank(c.expected, top))),
    misses: found.map(({ c, top }) => ({ c, lost: missing(c.expected, top) })).filter(({ lost }) => lost.length),
  };
  console.log(`| ${mode} | ${K_VALUES.map((k) => score(byMode[mode].recall[k])).join(' | ')} | ${score(byMode[mode].mrr)} |`);
}
const current = byMode[config.searchMode];
if (current.misses.length) {
  console.log(`\nNot in the top ${MAX_K} (${config.searchMode}):`);
  listMisses(current.misses);
}

// ---- 2. Sent to the AI --------------------------------------------------------
const sent = [];
for (const c of cases) {
  // The same call as ask() in rag.js makes for a question without history
  const { chunks } = await withScope(filesOf(c), () =>
    retrieve(c.question, LIST_INTENT.test(c.question), `${c.question} ${c.question}`, c.question));
  sent.push({ c, lost: missing(c.expected, ids(chunks)) });
}
const incomplete = sent.filter(({ lost }) => lost.length);
console.log(`\nSent to the AI (${config.searchMode}, TOP_K=${config.topK}): ${cases.length - incomplete.length}/${cases.length} questions got every expected chunk${incomplete.length ? '. Missing:' : '.'}`);
listMisses(incomplete);

// ---- Pass or fail -------------------------------------------------------------
const problems = [];
const recallNow = current.recall[MAX_K];
if (recallNow < MIN_RECALL) problems.push(`recall@${MAX_K} is ${recallNow.toFixed(3)}, minimum ${MIN_RECALL}`);
if (current.mrr < MIN_MRR) problems.push(`MRR@${MAX_K} is ${current.mrr.toFixed(3)}, minimum ${MIN_MRR}`);
if (incomplete.length > MAX_INCOMPLETE) problems.push(`questions missing a chunk: ${incomplete.length}, maximum ${MAX_INCOMPLETE}`);
console.log(problems.length ? `\nFAIL: ${problems.join('; ')}` : '\nPASS');
process.exitCode = problems.length ? 1 : 0; // non-zero exit = the CI build fails
