// Run with: npm run eval
// Automated test suite for TestDocs GPT (needs ANTHROPIC_API_KEY).
//
// For every question in eval/questions.json:
//   1. Ask the app the question (same code path as the web UI).
//   2. Rule check:  mustInclude texts must all appear, mustNotInclude must not.
//   3. Judge check: Claude compares the answer with the "expected" description
//      (an "LLM-as-judge") — needed for negative questions, where a good answer
//      is "I don't know" and simple keyword matching isn't enough.
// A test passes only when both checks pass. Results go to eval/report.md.
import fs from 'node:fs/promises';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';
import { ask } from './rag.js';

const evalDir = path.join(config.root, 'eval');
const cases = JSON.parse(await fs.readFile(path.join(evalDir, 'questions.json'), 'utf8'));
const client = new Anthropic();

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
  const msg = await client.beta.messages.create({
    model: config.claudeModel,
    max_tokens: 1000,
    output_config: { effort: 'low' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: `You grade answers from a QA documentation chatbot.
Compare the ANSWER with the EXPECTED behaviour. Minor wording differences are fine.
FAIL if the answer contradicts the expected behaviour, misses its key facts, or invents facts (IDs, names, numbers, steps) that the expected behaviour says must not appear.
Reply with exactly one line: "PASS: <short reason>" or "FAIL: <short reason>".`,
    messages: [{
      role: 'user',
      content: `QUESTION: ${c.question}\n\nEXPECTED: ${c.expected}\n\nANSWER:\n${answer}`,
    }],
  });
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  return { pass: /^PASS/i.test(text), note: text.replace(/^(PASS|FAIL):?\s*/i, '') };
}

const results = [];
for (const c of cases) {
  process.stdout.write(`${c.id} ${c.question} ... `);
  const { answer, sources } = await ask(c.question, () => {}, c.history || []);
  const rule = ruleCheck(c, answer);
  const verdict = await judge(c, answer);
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
  '# TestDocs GPT — Evaluation Report',
  '',
  `- Date: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
  `- Model: ${config.claudeModel} · TOP_K: ${config.topK} · Search: ${config.searchMode}`,
  `- **Result: ${passed}/${results.length} passed** (positive ${byType('positive')}, negative ${byType('negative')})`,
  '',
  '| ID | Type | Question | Rule check | Judge | Result |',
  '|---|---|---|---|---|---|',
  ...results.map((r) =>
    `| ${r.id} | ${r.type} | ${oneLine(r.question)} | ${r.rule.pass ? '✅' : '❌ ' + oneLine(r.rule.note)} | ${r.verdict.pass ? '✅' : '❌'} ${oneLine(r.verdict.note)} | ${r.pass ? '**PASS**' : '**FAIL**'} |`),
  '',
  '## Answers',
  '',
  ...results.flatMap((r) => [
    `### ${r.id} — ${r.question}`,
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

await fs.writeFile(path.join(evalDir, 'report.md'), report);
console.log(`\n${passed}/${results.length} passed. Full report: eval/report.md`);
process.exitCode = passed === results.length ? 0 : 1; // non-zero exit = failures (useful in CI)
