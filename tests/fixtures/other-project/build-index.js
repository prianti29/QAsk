// Builds index.json for these sample sheets (rows only, no vectors: the tests don't search).
// Run from the repo root: node tests/fixtures/other-project/build-index.js
import fs from 'node:fs';
import path from 'node:path';
import { csvToRecords } from '../../../src/loaders.js';

const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const items = fs.readdirSync(dir).filter((f) => f.endsWith('.csv')).flatMap((source) =>
  csvToRecords(fs.readFileSync(path.join(dir, source), 'utf8'))
    .map((r) => ({ id: `${source}#${r.key}`, source, text: `[${source}]\n${r.text}`, vector: [] })));
fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ model: 'none', items }, null, 1));
console.log(`${items.length} rows -> index.json`);
