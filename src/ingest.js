// Run with: npm run ingest
// Builds the index: load docs -> chunk -> embed -> save.
// Re-run it whenever you add or change files in /docs.
import { config } from './config.js';
import { loadDocuments } from './loaders.js';
import { chunkText } from './chunker.js';
import { embed } from './embeddings.js';
import { saveIndex } from './vector-store.js';
import { generateExamples } from './examples.js';

console.log('1) Loading documents from', config.docsDir);
const docs = await loadDocuments(config.docsDir);

console.log('\n2) Chunking...');
const chunks = [];
for (const doc of docs) {
  if (doc.records) {
    // Tables: one row = one chunk, cited by its first column (e.g. TC_LF_012)
    for (const r of doc.records) {
      chunks.push({ id: `${doc.source}#${r.key}`, source: doc.source, text: `[${doc.source}]\n${r.text}` });
    }
    console.log(`  ${doc.source}: ${doc.records.length} chunks (one per row)`);
    continue;
  }
  const pieces = chunkText(doc.text, config.chunkSize, config.chunkOverlap);
  pieces.forEach((text, i) => chunks.push({ id: `${doc.source}#${i + 1}`, source: doc.source, text }));
  console.log(`  ${doc.source}: ${pieces.length} chunks`);
}

console.log(`\n3) Embedding ${chunks.length} chunks (first run downloads the model)...`);
const BATCH = 16;
for (let i = 0; i < chunks.length; i += BATCH) {
  const batch = chunks.slice(i, i + BATCH);
  const vectors = await embed(batch.map((c) => c.text));
  batch.forEach((c, j) => (c.vector = vectors[j]));
  process.stdout.write(`  ${Math.min(i + BATCH, chunks.length)}/${chunks.length}\r`);
}

await saveIndex(chunks);
console.log(`\n\n4) Saved index to ${config.indexFile}`);

// Optional: needs the AI provider's API key (see AI_PROVIDER in .env). The index above is already saved either way.
console.log('\n5) Writing example questions for the web UI...');
try {
  const questions = await generateExamples(chunks);
  console.log(`  Saved ${questions.length} questions to ${config.examplesFile}`);
} catch (err) {
  console.log(`  Skipped (${err.message}). The web UI will show its default examples.`);
}

console.log('\nDone! Now try: npm run search "login lockout"  or  npm start');
