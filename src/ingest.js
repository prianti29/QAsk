// Run with: npm run ingest
// Builds the index: load docs -> chunk -> embed -> save.
// Re-run it whenever you add or change files in /docs (files uploaded on the page are indexed at once).
import { config } from './config.js';
import { loadDocuments } from './loaders.js';
import { toChunks, embedChunks } from './indexer.js';
import { saveIndex } from './vector-store.js';
import { generateExamples } from './examples.js';

console.log('1) Loading documents from', config.docsDir);
const docs = await loadDocuments(config.docsDir);

console.log('\n2) Chunking...');
const chunks = toChunks(docs, console.log);

console.log(`\n3) Embedding ${chunks.length} chunks (first run downloads the model)...`);
await embedChunks(chunks, (done, total) => process.stdout.write(`  ${done}/${total}\r`));

await saveIndex(chunks);
console.log(`\n\n4) Saved index to ${config.indexFile}`);

// Optional, needs an AI key. The index is already saved, so a failure here is harmless.
console.log('\n5) Writing example questions for the web UI...');
try {
  // On Vercel, keep the committed data/examples.json instead of spending an AI call per deploy
  if (process.env.VERCEL) throw new Error('Vercel build, kept data/examples.json');
  const questions = await generateExamples(chunks);
  console.log(`  Saved ${questions.length} questions to ${config.examplesFile}`);
} catch (err) {
  console.log(`  Skipped (${err.message}). The web UI will show its default examples.`);
}

console.log('\nDone! Now try: npm run search "login lockout"  or  npm start');
