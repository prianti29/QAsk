// Run with: npm run ask "your question"
// Full RAG: retrieve chunks + Claude writes the answer (needs ANTHROPIC_API_KEY).
import { ask } from './rag.js';

const question = process.argv.slice(2).join(' ');
if (!question) {
  console.log('Usage: npm run ask "which tests cover login?"');
  process.exit(1);
}

console.log(`\nQ: ${question}\n`);
const { sources, listOf } = await ask(question, (t) => process.stdout.write(t));
console.log('\n\nSources sent to Claude' + (listOf?.filters ? ` (${listOf.matched} of ${listOf.total} rows of ${listOf.source} with ${listOf.filters})` : listOf ? ` (all ${listOf.sent} rows of ${listOf.source})` : '') + ':');
for (const s of sources) {
  console.log(`  - ${s.id}` + (s.similarity == null ? '' : ` (meaning ${s.similarity}, keywords ${s.keyword})`));
}
