// Example questions shown as buttons in the web UI.
//
// generateExamples() asks the AI model (Claude or Gemini) to write questions that the ingested docs can answer
// and saves them to data/examples.json. It runs at the end of `npm run ingest`,
// or on its own with `npm run examples`.
// loadExamples() reads that file, or returns DEFAULT_EXAMPLES if it doesn't exist yet.
import fs from 'node:fs/promises';
import { config } from './config.js';
import { complete, providerName } from './llm.js';

export const DEFAULT_EXAMPLES = [
  'Which test cases check invalid login credentials?',
  'What happens after 5 failed login attempts?',
  'What warning messages show when registering with empty fields?',
  'Which P0 and P1 scenarios have no detailed test cases yet?',
];

const MAX_CHUNKS = 40;       // how many chunks Claude sees when writing questions
const MAX_CHUNK_CHARS = 600; // trim each chunk so the prompt stays small
const COUNT = 8;             // how many questions to ask for

// Take chunks from every source in turn, so each document is represented.
function sampleChunks(chunks) {
  const bySource = new Map();
  for (const c of chunks) {
    if (!bySource.has(c.source)) bySource.set(c.source, []);
    bySource.get(c.source).push(c);
  }
  const queues = [...bySource.values()];
  const picked = [];
  for (let round = 0; picked.length < MAX_CHUNKS; round++) {
    let added = false;
    for (const q of queues) {
      // Spread picks across each document instead of taking only its first rows
      const step = Math.max(1, Math.floor(q.length / MAX_CHUNKS));
      const c = q[round * step];
      if (c && picked.length < MAX_CHUNKS) { picked.push(c); added = true; }
    }
    if (!added) break;
  }
  return picked;
}

export async function generateExamples(chunks) {
  const docs = sampleChunks(chunks)
    .map((c) => `<document id="${c.id}">\n${c.text.slice(0, MAX_CHUNK_CHARS)}\n</document>`)
    .join('\n');

  const text = await complete({
    maxTokens: 2000,
    effort: 'low',
    system: `You write example questions for TestDocs GPT, a chat tool where a QA team asks about their test plans, requirements and bug reports.
Write questions a tester would really ask, each answerable from the excerpts given.
Rules:
- Cover different documents and different kinds of question (lookups, edge cases, coverage gaps, expected results).
- Each question is one sentence, under 90 characters, and does not mention chunk ids.
- Reply with ONLY a JSON array of strings, no other text.`,
    messages: [{ role: 'user', content: `<documents>\n${docs}\n</documents>\n\nWrite ${COUNT} example questions.` }],
  });

  const match = text.match(/\[[\s\S]*\]/);
  if (!match) throw new Error(`${providerName()} did not return a JSON array`);
  const questions = JSON.parse(match[0])
    .filter((q) => typeof q === 'string' && q.trim())
    .map((q) => q.trim());
  if (!questions.length) throw new Error(`${providerName()} returned no questions`);

  await fs.writeFile(config.examplesFile, JSON.stringify(questions, null, 2));
  return questions;
}

export async function loadExamples() {
  try {
    const list = JSON.parse(await fs.readFile(config.examplesFile, 'utf8'));
    if (Array.isArray(list) && list.length) return list;
  } catch {
    // No examples file yet (or it is broken): use the defaults
  }
  return DEFAULT_EXAMPLES;
}
