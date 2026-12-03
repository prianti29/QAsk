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
  docsDir: path.join(root, 'docs'),          // put your QA documents here
  indexFile: process.env.INDEX_FILE || path.join(root, 'data', 'index.json'), // the "vector database" (a JSON file)
  examplesFile: path.join(root, 'data', 'examples.json'), // example questions shown in the web UI

  // Embedding model: runs locally on your PC, free, no API key needed.
  // It turns text into a list of 384 numbers that capture its meaning.
  embeddingModel: 'Xenova/all-MiniLM-L6-v2',

  // Chunking: documents are split into small overlapping pieces.
  chunkSize: 800,     // characters per chunk
  chunkOverlap: 150,  // characters shared between neighbouring chunks

  // Which AI writes the answers: 'claude' or 'gemini' (see src/llm.js).
  // If AI_PROVIDER isn't set, Gemini is used when only a Google key is present.
  aiProvider,
  // Model for that provider. CLAUDE_MODEL still works for older .env files.
  aiModel: process.env.AI_MODEL
    || (aiProvider === 'claude' && process.env.CLAUDE_MODEL)
    || DEFAULT_MODELS[aiProvider],
  topK: Number(process.env.TOP_K || 3),  // how many chunks to retrieve from the vector database
  // How chunks are found: 'hybrid' (meaning + keywords, best), 'vector' (meaning only),
  // or 'keyword' (BM25 words only). Try each with `npm run eval` to compare.
  searchMode: process.env.SEARCH_MODE || 'hybrid',
  port: Number(process.env.PORT || 3000),
  // Only this computer can open the app. Every question spends YOUR API credit, so
  // don't open it to the network (HOST=0.0.0.0) unless you add a login first.
  host: process.env.HOST || '127.0.0.1',
};
