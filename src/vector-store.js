// STEP 4 of RAG: STORE + RETRIEVE — a tiny vector database with hybrid search.
//
// Real projects use ChromaDB, Pinecone, pgvector, etc. Here we keep it simple:
// all chunks + their vectors live in one JSON file.
//
// Search runs two ways and merges the results (SEARCH_MODE=hybrid, the default):
//   - vector search:  closest MEANING   (good for paraphrases)
//   - keyword search: matching WORDS    (good for IDs like TC_LF_003, values like P0)
// Merging uses Reciprocal Rank Fusion: a chunk gets 1/(60 + rank) points from each
// list it appears in. Ranks are used instead of raw scores because cosine scores
// (0–1) and BM25 scores (0–20+) are on different scales.
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { embed, cosineSimilarity } from './embeddings.js';
import { BM25 } from './keyword-search.js';

const RRF_K = 60; // standard constant; larger = flatter weighting of top ranks
// Keyword matches must score at least this share of the best keyword score to count.
// Without it, chunks matching only common words ("scenarios", "priority") crowd out
// the ones matching the rare, important word ("P0").
const KEYWORD_MIN_SHARE = 0.5;

export async function saveIndex(items) {
  await fs.mkdir(path.dirname(config.indexFile), { recursive: true });
  await fs.writeFile(config.indexFile, JSON.stringify({ model: config.embeddingModel, items }));
}

let cache = null;
let cacheTime = 0;
let bm25 = null;
// Loads the index once and keeps it in memory, but reloads it when the file
// changes, so a running server picks up a new `npm run ingest` without a restart.
export async function loadIndex() {
  let mtime;
  try {
    mtime = (await fs.stat(config.indexFile)).mtimeMs;
  } catch {
    throw new Error('No index found. Run "npm run ingest" first.');
  }
  if (cache && mtime === cacheTime) return cache;
  cache = JSON.parse(await fs.readFile(config.indexFile, 'utf8')).items;
  cacheTime = mtime;
  bm25 = new BM25(cache.map((item) => item.text)); // keyword index, built in memory
  return cache;
}

// Names of all indexed documents (e.g. "opencart-login.csv").
export async function listSources() {
  return [...new Set((await loadIndex()).map((item) => item.source))];
}

// Every chunk from one document, in document order (used for "list all ..." questions).
export async function chunksFromSource(source) {
  const items = await loadIndex();
  return items
    .filter((item) => item.source === source)
    .map(({ vector, ...rest }) => ({ ...rest, score: null, similarity: null, keyword: null }));
}

// Indexes of items sorted best-first by a score list (items scoring 0 are left out).
function rankBy(scores) {
  return scores
    .map((s, i) => [i, s])
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([i]) => i);
}

// Find the topK chunks that best match the question.
// Each result has: score (used for ranking), similarity (cosine), keyword (BM25).
export async function search(question, topK = config.topK, mode = config.searchMode) {
  const items = await loadIndex();

  const [qVector] = await embed([question]);
  const similarity = items.map((item) => cosineSimilarity(qVector, item.vector));
  const keyword = bm25.score(question);

  let score;
  if (mode === 'vector') {
    score = similarity;
  } else if (mode === 'keyword') {
    score = keyword;
  } else {
    score = new Array(items.length).fill(0);
    const best = Math.max(0, ...keyword);
    const strongKeyword = keyword.map((s) => (s >= best * KEYWORD_MIN_SHARE ? s : 0));
    for (const ranking of [rankBy(similarity), rankBy(strongKeyword)]) {
      ranking.forEach((i, rank) => { score[i] += 1 / (RRF_K + rank + 1); });
    }
  }

  return items
    .map(({ vector, ...rest }, i) => ({ ...rest, score: score[i], similarity: similarity[i], keyword: keyword[i] }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
