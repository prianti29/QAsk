// Vercel build (npm run vercel-build): builds the search index from docs/ and puts the
// Markdown/sanitizer scripts in public/vendor, because Vercel serves public/ directly.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

fs.mkdirSync('public/vendor', { recursive: true });
fs.copyFileSync('node_modules/marked/lib/marked.umd.js', 'public/vendor/marked.js');
fs.copyFileSync('node_modules/dompurify/dist/purify.min.js', 'public/vendor/purify.js');

execFileSync(process.execPath, ['src/ingest.js'], { stdio: 'inherit' });

// RERANK=1: download the cross-encoder now, into .cache (bundled with the function, see
// vercel.json), because the deployed function can't write files to download it later.
const { config } = await import('../src/config.js');
if (config.rerank) {
  const { rerankScores } = await import('../src/reranker.js');
  await rerankScores('warm up', ['the reranker model is downloaded']);
  console.log(`Downloaded the reranker model ${config.rerankModel}`);
}
