// Run with: npm run ask "your question"
// Full RAG: retrieve chunks + Claude writes the answer (needs ANTHROPIC_API_KEY).
import { ask } from './rag.js';

const question = process.argv.slice(2).join(' ');
if (!question) {
  console.log('Usage: npm run ask "which tests cover login?"');
  process.exit(1);
}

console.log(`\nQ: ${question}\n`);
const { sources } = await ask(question, (t) => process.stdout.write(t));
console.log('\n\nSources searched:');
for (const s of sources) console.log(`  - ${s.id} (score ${s.score})`);
