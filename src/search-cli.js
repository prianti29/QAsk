// Run with: npm run search "your question"
// Shows ONLY the retrieval step (no Claude call, no API key needed).
// Great for learning: see which chunks the vector search picks and their scores.
import { search } from './vector-store.js';

const question = process.argv.slice(2).join(' ');
if (!question) {
  console.log('Usage: npm run search "which tests cover login?"');
  process.exit(1);
}

const results = await search(question);
console.log(`\nTop ${results.length} chunks for: "${question}"\n`);
for (const r of results) {
  console.log(`[${r.id}]  score=${r.score.toFixed(3)}`);
  console.log('  ' + r.text.slice(0, 200).replace(/\s+/g, ' ') + '...\n');
}
