// STEP 4 of RAG: STORE + RETRIEVE. All chunks and their vectors live in one JSON file
// (vectors saved as base64 Float32, see vector-codec.js).
// Hybrid search merges vector (meaning) and keyword (exact words) results with
// Reciprocal Rank Fusion: 1/(60 + rank) points per list, since the two scores use
// different scales.
import fs from 'node:fs/promises';
import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import { config } from './config.js';
import { embed, cosineSimilarity } from './embeddings.js';
import { BM25 } from './keyword-search.js';
import { uploadedItems, blobEnabled } from './blob-store.js';
import { rerank } from './reranker.js';
import { encodeItem, decodeVector } from './vector-codec.js';

const RRF_K = 60; // standard constant; larger = flatter weighting of top ranks
// Keyword matches must score at least this share of the best keyword score to count.
// Without it, chunks matching only common words ("scenarios", "priority") crowd out
// the ones matching the rare, important word ("P0").
const KEYWORD_MIN_SHARE = 0.5;
// RERANK=1: the cross-encoder re-scores this many of the best hybrid results. Only for
// normal questions (topK up to RERANK_MAX_TOPK), not the long lists that list mode asks for.
const RERANK_POOL = 20;
const RERANK_MAX_TOPK = 10;

export async function saveIndex(items) {
  await fs.mkdir(path.dirname(config.indexFile), { recursive: true });
  await fs.writeFile(config.indexFile, JSON.stringify({ model: config.embeddingModel, items: items.map(encodeItem) }));
}

// The file a chunk came from (indexes built before uploads existed have only `source`)
export const fileOf = (item) => item.file || item.source;

// The index in data/index.json, as built by `npm run ingest` (or a Vercel deploy)
export async function readBaseIndex() {
  try {
    return JSON.parse(await fs.readFile(config.indexFile, 'utf8')).items;
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

// ---- Which documents a question may use ----------------------------------------
// The page can limit a chat to some files or sheets ("Ask about: Pengine_API_TestCases.xlsx",
// or just its "Pengine_API_TestCases.xlsx › Products" sheet).
// withScope() runs one request with that limit; everything below (search, the sheet list,
// list questions, ID checks) then sees only those files, as if nothing else was indexed.
const scopeStore = new AsyncLocalStorage();
export function withScope(files, fn) {
  const list = Array.isArray(files) ? files.filter((f) => typeof f === 'string' && f) : [];
  return scopeStore.run(list.length ? new Set(list) : null, fn);
}

let cache = null;
let cacheKey = '';
let bm25 = null;
let baseFiles = new Set();
const scoped = new Map(); // "files" -> { items, bm25 } for the current index
// Loads the index once and keeps it in memory, but reloads it when it changes, so a
// running server picks up `npm run ingest` and uploads without a restart.
// On Vercel, files uploaded to Blob are added, replacing a built-in file of the same name.
async function loadAll() {
  let mtime = 0;
  try {
    mtime = (await fs.stat(config.indexFile)).mtimeMs;
  } catch { /* no index yet: uploads only */ }
  const uploads = await uploadedItems();
  if (!mtime && !uploads.items.length) throw new Error('No documents yet. Upload a file, or add files to docs/ and run "npm run ingest".');
  const key = `${mtime}|${uploads.etag}`;
  if (cache && key === cacheKey) return cache;
  scoped.clear();
  const base = await readBaseIndex();
  baseFiles = new Set(base.map(fileOf));
  const replaced = new Set(uploads.items.map(fileOf));
  // Copies with Float32Array vectors (a quarter of the memory of a list of JS numbers),
  // so the upload store's own objects stay as they were read.
  cache = [...base.filter((item) => !replaced.has(fileOf(item))), ...uploads.items]
    .map((item) => ({ ...item, vector: decodeVector(item.vector) }));
  cacheKey = key;
  bm25 = new BM25(cache.map((item) => item.text)); // keyword index, built in memory
  return cache;
}

// The chunks (and keyword index) this request may use. A limit naming no indexed file
// (all of them deleted) is ignored.
async function current() {
  const all = await loadAll();
  const scope = scopeStore.getStore();
  if (!scope) return { items: all, bm25 };
  const key = [...scope].sort().join('|');
  if (!scoped.has(key)) {
    const items = all.filter((item) => scope.has(fileOf(item)) || scope.has(item.source));
    scoped.set(key, items.length ? { items, bm25: new BM25(items.map((item) => item.text)) } : { items: all, bm25 });
  }
  return scoped.get(key);
}

export async function loadIndex() {
  return (await current()).items;
}

// Every indexed file with its chunk count; `builtIn` = from docs/ in the deploy, not uploaded;
// `sheets` = a workbook's sheets ("plan.xlsx › Login"), when it has more than one
export async function listFiles() {
  const counts = new Map();
  const sheets = new Map();
  for (const item of await loadAll().catch(() => [])) {
    const file = fileOf(item);
    counts.set(file, (counts.get(file) || 0) + 1);
    if (!sheets.has(file)) sheets.set(file, new Map());
    sheets.get(file).set(item.source, (sheets.get(file).get(item.source) || 0) + 1);
  }
  const uploaded = new Set((await uploadedItems()).items.map(fileOf));
  return [...counts].map(([name, chunks]) => ({
    name,
    chunks,
    builtIn: (blobEnabled() || Boolean(process.env.VERCEL)) && baseFiles.has(name) && !uploaded.has(name),
    ...(sheets.get(name).size > 1 && { sheets: [...sheets.get(name)].map(([source, rows]) => ({ source, rows })) }),
  }));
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
  const { items, bm25: keywords } = await current();

  const [qVector] = await embed([question]);
  const similarity = items.map((item) => cosineSimilarity(qVector, item.vector));
  const keyword = keywords.score(question);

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

  const ranked = items
    .map(({ vector, ...rest }, i) => ({ ...rest, score: score[i], similarity: similarity[i], keyword: keyword[i] }))
    .sort((a, b) => b.score - a.score);
  if (config.rerank && mode === 'hybrid' && topK <= RERANK_MAX_TOPK) {
    try {
      return (await rerank(question, ranked.slice(0, Math.max(RERANK_POOL, topK)))).slice(0, topK);
    } catch (err) {
      console.warn(`Rerank skipped (${err.message}); using the hybrid ranking.`);
    }
  }
  return ranked.slice(0, topK);
}
