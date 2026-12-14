// Run with: npm run eval
// Automated test suite for QAsk (needs the API key of AI_PROVIDER).
//
// For every question in eval/questions.json:
//   1. Ask the app the question (same code path as the web UI).
//   2. Rule check:  mustInclude texts must all appear, mustNotInclude must not.
//   3. Judge check: the AI compares the answer with "expected" (LLM-as-judge),
//      needed where a good answer is "I don't know".
// Each question is asked about its "files" ("all" = every document), else about the OpenCart
// documents most questions were written for, so adding files to docs/ doesn't change the answers.
// A test passes only when both checks pass. Results go to eval/report.md.
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { complete, isBusyError } from './llm.js';
import { ask } from './rag.js';
import { listFiles, withScope } from './vector-store.js';

const evalDir = path.join(config.root, 'eval');
const allCases = JSON.parse(await fs.readFile(path.join(evalDir, 'questions.json'), 'utf8'));
// Optional filter: `npm run eval -- negative` (a type) or `npm run eval -- N7 N8` (IDs).
// A filtered run writes eval/report-<filter>.md, so the full report is kept.
const filters = process.argv.slice(2).map((a) => a.toLowerCase());
const cases = filters.length
  ? allCases.filter((c) => filters.includes(c.type) || filters.includes(c.id.toLowerCase()))
  : allCases;
if (!cases.length) throw new Error(`No eval cases match: ${filters.join(' ')}`);
const reportName = filters.length ? `report-${filters.join('-')}.md` : 'report.md';

const OPENCART = ['opencart-login.csv', 'opencart-logout.csv', 'opencart-register.csv', 'opencart-test-scenarios.csv', 'opencart-overview.md'];
const filesOf = (c) => (c.files === 'all' ? [] : c.files || OPENCART);
// A limit naming a missing file would be ignored by the search, and the test would mislead
const indexed = new Set((await listFiles()).flatMap((f) => [f.name, ...(f.sheets || []).map((s) => s.source)]));
const notIndexed = [...new Set(cases.flatMap(filesOf))].filter((f) => !indexed.has(f));
if (notIndexed.length) throw new Error(`Not in the index (run "npm run ingest"): ${notIndexed.join(', ')}`);

function ruleCheck(c, answer) {
  const lower = answer.toLowerCase();
  const missing = (c.mustInclude || []).filter((t) => !lower.includes(t.toLowerCase()));
  const forbidden = (c.mustNotInclude || []).filter((t) => lower.includes(t.toLowerCase()));
  const problems = [
    ...missing.map((t) => `missing "${t}"`),
    ...forbidden.map((t) => `contains forbidden "${t}"`),
  ];
  return { pass: problems.length === 0, note: problems.join('; ') };
}

async function judge(c, answer) {
  const text = await complete({
    maxTokens: 1000,
    effort: 'low',
    system: `You grade answers from a QA documentation chatbot.
Compare the ANSWER with the EXPECTED behaviour. Minor wording differences are fine.
FAIL if the answer contradicts the expected behaviour, misses its key facts, or invents facts (IDs, names, numbers, steps) that the expected behaviour says must not appear.
Reply with exactly one line: "PASS: <short reason>" or "FAIL: <short reason>".`,
    messages: [{
      role: 'user',
      content: `QUESTION: ${c.question}\n\nEXPECTED: ${c.expected}\n\nANSWER:\n${answer}`,
    }],
  });
  // Some models think out loud before the verdict: use the LAST line that starts with PASS/FAIL.
  const verdictLine = text.split('\n').map((l) => l.trim().replace(/^\W+/, '')).filter((l) => /^(PASS|FAIL)\b/i.test(l)).pop();
  if (!verdictLine) return { pass: false, note: `No PASS/FAIL verdict from the judge: ${text.slice(0, 200)}` };
  return { pass: /^PASS/i.test(verdictLine), note: verdictLine.replace(/^(PASS|FAIL)\W*\s*/i, '') };
}

// The free Gemini tier allows few requests a minute, and a run makes about 100. When llm.js has
// used up its own retries, wait for a new minute and try again, so a limit isn't a failed test.
const BUSY_TRIES = 4;
async function patiently(fn) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= BUSY_TRIES || !isBusyError(err)) throw err;
      console.warn('  (AI still busy: waiting 65 s, then asking again)');
      await new Promise((r) => setTimeout(r, 65_000));
    }
  }
}

const results = [];
for (const c of cases) {
  process.stdout.write(`${c.id} ${c.question} ... `);
  let answer = '';
  let sources = [];
  let rule;
  let verdict;
  try {
    ({ answer, sources } = await patiently(() => withScope(filesOf(c), () => ask(c.question, () => {}, c.history || []))));
    rule = ruleCheck(c, answer);
    verdict = await patiently(() => judge(c, answer));
  } catch (err) {
    // One failed API call (e.g. a rate limit) should not stop the whole run.
    rule ??= { pass: false, note: `error: ${String(err.message).slice(0, 150)}` };
    verdict = { pass: false, note: `not judged (error: ${String(err.message).slice(0, 150)})` };
  }
  const pass = rule.pass && verdict.pass;
  results.push({ ...c, answer, sources: sources.map((s) => s.id), rule, verdict, pass });
  console.log(pass ? 'PASS' : `FAIL (${[rule.note, verdict.pass ? '' : verdict.note].filter(Boolean).join(' | ')})`);
}

const passed = results.filter((r) => r.pass).length;
const byType = (t) => {
  const list = results.filter((r) => r.type === t);
  return `${list.filter((r) => r.pass).length}/${list.length}`;
};
const oneLine = (s) => s.replace(/\s+/g, ' ').replace(/\|/g, '/').trim();

const report = [
  '# QAsk — Evaluation Report',
  '',
  `- Date: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
  `- Model: ${config.aiProvider} / ${config.aiModel} · TOP_K: ${config.topK} · Search: ${config.searchMode}`,
  `- **Result: ${passed}/${results.length} passed** (positive ${byType('positive')}, negative ${byType('negative')})`,
  '',
  '| ID | Type | Question | Rule check | Judge | Result |',
  '|---|---|---|---|---|---|',
  ...results.map((r) =>
    `| ${r.id} | ${r.type}${r.category ? ' (' + r.category + ')' : ''} | ${oneLine(r.question)} | ${r.rule.pass ? '✅' : '❌ ' + oneLine(r.rule.note)} | ${r.verdict.pass ? '✅' : '❌'} ${oneLine(r.verdict.note)} | ${r.pass ? '**PASS**' : '**FAIL**'} |`),
  '',
  '## Answers',
  '',
  ...results.flatMap((r) => [
    `### ${r.id} — ${r.question}`,
    `**Asked about:** ${filesOf(r).join(', ') || 'all documents'}`,
    '',
    `**Expected:** ${r.expected}`,
    '',
    `**Retrieved chunks:** ${r.sources.join(', ')}`,
    '',
    '**Answer:**',
    '',
    r.answer.trim().split('\n').map((l) => '> ' + l).join('\n'),
    '',
  ]),
].join('\n');

await fs.writeFile(path.join(evalDir, reportName), report);
console.log(`\n${passed}/${results.length} passed. Full report: eval/${reportName}`);
process.exitCode = passed === results.length ? 0 : 1; // non-zero exit = failures (useful in CI)
