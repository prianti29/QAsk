// Run with: npm run examples
// Rewrites data/examples.json from the existing index, without re-embedding the docs.
import { config } from './config.js';
import { generateExamples } from './examples.js';
import { loadIndex } from './vector-store.js';

const chunks = await loadIndex();
const questions = await generateExamples(chunks);
console.log(`Saved ${questions.length} example questions to ${config.examplesFile}:`);
for (const q of questions) console.log('  - ' + q);
