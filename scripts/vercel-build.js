// Vercel build (npm run vercel-build): builds the search index from docs/ and puts the
// Markdown/sanitizer scripts in public/vendor, because Vercel serves public/ directly.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

fs.mkdirSync('public/vendor', { recursive: true });
fs.copyFileSync('node_modules/marked/lib/marked.umd.js', 'public/vendor/marked.js');
fs.copyFileSync('node_modules/dompurify/dist/purify.min.js', 'public/vendor/purify.js');

execFileSync(process.execPath, ['src/ingest.js'], { stdio: 'inherit' });
