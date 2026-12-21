// Central settings for the whole app.
import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DEFAULT_MODELS = { claude: 'claude-haiku-5-5', gemini: 'gemini-2.5-flash' };
const aiProvider = (process.env.AI_PROVIDER
  || (process.env.GOOGLE_API_KEY && !process.env.ANTHROPIC_API_KEY ? 'gemini' : 'claude')).toLowerCase();
if (!DEFAULT_MODELS[aiProvider]) {
  throw new Error(`AI_PROVIDER must be "claude" or "gemini" (got "${aiProvider}")`);
}

export const config = {
  root,
  docsDir: process.env.DOCS_DIR || path.join(root, 'docs'), // put your QA documents here
  indexFile: process.env.INDEX_FILE || path.join(root, 'data', 'index.json'), // the "vector database" (a JSON file)
  examplesFile: path.join(root, 'data', 'examples.json'), // example questions shown in the web UI
  fileExamplesFile: path.join(root, 'data', 'file-examples.json'), // questions about each uploaded file

  // Runs locally, free: turns text into 384 numbers that capture its meaning.
  embeddingModel: 'Xenova/all-MiniLM-L6-v2',

  chunkSize: 800,     // characters per chunk
  chunkOverlap: 150,  // characters shared between neighbouring chunks

  // 'claude' or 'gemini'. Unset: Gemini if only a Google key is present.
  aiProvider,
  // Tried when Gemini's main model stays busy (AI_FALLBACK_MODEL= turns it off).
  // A different model from the main one on purpose: Google serves gemini-2.5-flash as
  // gemini-3.5-flash-lite, so that name would be busy at the same time.
  aiFallbackModel: process.env.AI_FALLBACK_MODEL ?? (aiProvider === 'gemini' ? 'gemini-3.1-flash-lite' : ''),
  // CLAUDE_MODEL still works for older .env files.
  aiModel: process.env.AI_MODEL
    || (aiProvider === 'claude' && process.env.CLAUDE_MODEL)
    || DEFAULT_MODELS[aiProvider],
  topK: Number(process.env.TOP_K || 3),  // chunks per normal question (list questions send every matching row)
  // 'hybrid' (best), 'vector' or 'keyword'
  searchMode: process.env.SEARCH_MODE || 'hybrid',
  // RERANK=1: a cross-encoder re-scores the best hybrid results (more exact, a bit slower)
  rerank: /^(1|true|yes|on)$/i.test(process.env.RERANK || ''),
  rerankModel: process.env.RERANK_MODEL || 'Xenova/ms-marco-MiniLM-L-6-v2',
  port: Number(process.env.PORT || 3000),
  // This computer only: every question spends your API credit.
  host: process.env.HOST || '127.0.0.1',
  // When set, the page asks for this password before search or answers work
  appPassword: process.env.APP_PASSWORD || '',
  // Questions each visitor (IP address) may ask per minute; each one spends API credit. 0 = no limit.
  askPerMinute: Number(process.env.ASK_PER_MINUTE ?? 20),
};
