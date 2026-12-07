// STEPS 2–3 of RAG: CHUNK + EMBED. Used by `npm run ingest` and by uploads from the page.
import { config } from './config.js';
import { chunkText } from './chunker.js';
import { embed } from './embeddings.js';

// Documents from loaders.js -> chunks { id, source, file, table?, text }
export function toChunks(docs, log = () => {}) {
  const chunks = [];
  for (const doc of docs) {
    if (doc.records) {
      // Tables: one row = one chunk, cited by its first column (e.g. TC_LF_012)
      for (const r of doc.records) {
        chunks.push({ id: `${doc.source}#${r.key}`, source: doc.source, file: doc.file, table: true, text: `[${doc.source}]\n${r.text}` });
      }
      log(`  ${doc.source}: ${doc.records.length} chunks (one per row)`);
      continue;
    }
    const pieces = chunkText(doc.text, config.chunkSize, config.chunkOverlap);
    pieces.forEach((text, i) => chunks.push({ id: `${doc.source}#${i + 1}`, source: doc.source, file: doc.file, text }));
    log(`  ${doc.source}: ${pieces.length} chunks`);
  }
  return chunks;
}

// Adds .vector to every chunk, a batch at a time. Chunks of similar length go together:
// a batch is padded to its longest text, so mixing short and long ones wastes time
// (sorted, small batches embed a 1,900-row workbook about twice as fast).
export async function embedChunks(chunks, progress = () => {}) {
  const BATCH = 8;
  const byLength = [...chunks].sort((a, b) => a.text.length - b.text.length);
  for (let i = 0; i < byLength.length; i += BATCH) {
    const batch = byLength.slice(i, i + BATCH);
    const vectors = await embed(batch.map((c) => c.text));
    batch.forEach((c, j) => (c.vector = vectors[j]));
    progress(Math.min(i + BATCH, chunks.length), chunks.length);
  }
  return chunks;
}
