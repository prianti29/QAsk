// The questions in eval/questions.json, shared by the two evals: eval.js (answers) and
// retrieval-eval.js (search).
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

export const evalDir = path.join(config.root, 'eval');
export const allCases = JSON.parse(await fs.readFile(path.join(evalDir, 'questions.json'), 'utf8'));

// The documents a question is asked about: its own "files" ("all" = every document), else the
// OpenCart documents, so adding files to docs/ doesn't change what the others should answer.
const OPENCART = ['opencart-login.csv', 'opencart-logout.csv', 'opencart-register.csv', 'opencart-test-scenarios.csv', 'opencart-overview.md'];
export const filesOf = (c) => (c.files === 'all' ? [] : c.files || OPENCART);
