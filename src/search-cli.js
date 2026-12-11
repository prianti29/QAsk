// Run with: npm run search "your question"
// Shows ONLY the retrieval step (no AI call, no API key needed).
//   similarity = meaning match (cosine, 0–1)   keyword = word match (BM25, 0 = no shared words)
// Compare modes:  $env:SEARCH_MODE="vector"; npm run search "..."
//   with the cross-encoder:  $env:RERANK="1"; npm run search "..."
import { search } from './vector-store.js';
import { config } from './config.js';

const question = process.argv.slice(2).join(' ');
if (!question) {
  console.log('Usage: npm run search "which tests cover login?"');
  process.exit(1);
}

const results = await search(question);
console.log(`\nTop ${results.length} chunks (${config.searchMode} search${config.rerank ? ' + rerank' : ''}) for: "${question}"\n`);
for (const r of results) {
  console.log(`[${r.id}]  similarity=${r.similarity.toFixed(3)}  keyword=${r.keyword.toFixed(2)}${r.rerank != null ? `  rerank=${r.rerank.toFixed(2)}` : ''}`);
  console.log('  ' + r.text.slice(0, 200).replace(/\s+/g, ' ') + '...\n');
}
