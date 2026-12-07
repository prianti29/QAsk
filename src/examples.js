// Example questions shown as buttons in the web UI.
// generateExamples(): the AI writes questions your docs can answer -> data/examples.json
//   (runs at the end of `npm run ingest`, or alone with `npm run examples`).
// loadExamples(): reads that file, or DEFAULT_EXAMPLES if it doesn't exist yet, plus the
//   questions written for each uploaded file (newest first), so the page can ask about it.
import fs from 'node:fs/promises';
import { config } from './config.js';
import path from 'node:path';
import { complete, providerName } from './llm.js';
import { blobEnabled, uploadedItems, updateExamples } from './blob-store.js';

const DEFAULT_EXAMPLES = [
  'Which test cases check invalid login credentials?',
  'What happens after 5 failed login attempts?',
  'What warning messages show when registering with empty fields?',
  'Which P0 and P1 scenarios have no detailed test cases yet?',
];

const MAX_CHUNKS = 40;       // how many chunks the AI sees when writing questions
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

// Questions about the given chunks (the AI writes them; nothing is saved)
export async function writeExamples(chunks) {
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
  return questions;
}

// For npm run ingest / npm run examples: questions about all of docs/ -> data/examples.json
export async function generateExamples(chunks) {
  const questions = await writeExamples(chunks);
  await fs.writeFile(config.examplesFile, JSON.stringify(questions, null, 2));
  return questions;
}

async function loadBaseExamples() {
  try {
    const list = JSON.parse(await fs.readFile(config.examplesFile, 'utf8'));
    if (Array.isArray(list) && list.length) return list;
  } catch {
    // No examples file yet (or it is broken): use the defaults
  }
  return DEFAULT_EXAMPLES;
}

// { questions, files: [{ file, questions }] } — files are uploads still indexed, newest first
export async function loadExamples(indexedFiles) {
  const perFile = await readFileExamples();
  const files = Object.entries(perFile)
    .filter(([file]) => !indexedFiles || indexedFiles.includes(file))
    .sort((a, b) => (b[1].added || 0) - (a[1].added || 0))
    .map(([file, e]) => ({ file, questions: e.questions }));
  return { questions: await loadBaseExamples(), files };
}

// ---- Questions per uploaded file ---------------------------------------------
// Kept in data/file-examples.json locally, or next to the upload in Blob on Vercel.
export async function readFileExamples() {
  if (blobEnabled()) return (await uploadedItems()).examples || {};
  try {
    return JSON.parse(await fs.readFile(config.fileExamplesFile, 'utf8'));
  } catch {
    return {};
  }
}

export async function setFileExamples(file, questions) {
  const change = (all) => {
    const next = { ...all };
    if (questions) next[file] = { added: Date.now(), questions };
    else delete next[file];
    return next;
  };
  if (blobEnabled()) return updateExamples(change);
  const next = change(await readFileExamples());
  await fs.mkdir(path.dirname(config.fileExamplesFile), { recursive: true });
  await fs.writeFile(config.fileExamplesFile, JSON.stringify(next, null, 2));
}

// Without an AI (no key, or it is busy): simple questions from the sheet's own IDs and columns
export function fallbackExamples(chunks, layout) {
  const questions = [];
  for (const source of [...new Set(chunks.map((c) => c.source))]) {
    const t = layout?.table(source);
    if (!t) continue;
    const name = layout.moduleName(source);
    const first = t.rows[0]?.id.split('#')[1];
    questions.push(`Give me all ${name} test cases`);
    if (first) questions.push(`What does ${first} check?`);
    if (t.role.result) questions.push(`Which ${name} test cases failed?`);
    if (t.role.priority) questions.push(`Which ${name} test cases have the highest ${t.role.priority.toLowerCase()}?`);
    if (t.role.type) questions.push(`List the negative ${name} test cases`);
  }
  if (!questions.length) questions.push(`Summarize ${chunks[0]?.file || 'this document'}`, 'What does this document cover?');
  return questions.slice(0, 8);
}
