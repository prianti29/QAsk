// STEP 4 of RAG: STORE + RETRIEVE — a tiny vector database.
//
// Real projects use ChromaDB, Pinecone, pgvector, etc. Here we keep it simple:
// all chunks + their vectors live in one JSON file, and search compares the
// question's vector against every chunk. Fine for hundreds of documents.
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { embed, cosineSimilarity } from './embeddings.js';

export async function saveIndex(items) {
  await fs.mkdir(path.dirname(config.indexFile), { recursive: true });
  await fs.writeFile(config.indexFile, JSON.stringify({ model: config.embeddingModel, items }));
}

let cache = null;
export async function loadIndex() {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(config.indexFile, 'utf8');
    cache = JSON.parse(raw).items;
    return cache;
  } catch {
    throw new Error('No index found. Run "npm run ingest" first.');
  }
}

// Find the topK chunks whose meaning is closest to the question.
export async function search(question, topK = config.topK) {
  const items = await loadIndex();
  const [qVector] = await embed([question]);
  return items
    .map((item) => ({ ...item, score: cosineSimilarity(qVector, item.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map(({ vector, ...rest }) => rest); // drop the big vector from results
}
