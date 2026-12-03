// Run with: npm start   then open http://localhost:3000
import express from 'express';
import path from 'node:path';
import { config } from './config.js';
import { ask } from './rag.js';
import { search } from './vector-store.js';
import { loadExamples } from './examples.js';
import { keyName, providerName } from './llm.js';

const app = express();
app.use(express.json());
app.use(express.static(path.join(config.root, 'public')));
// Markdown renderer + HTML sanitizer for the chat page, served from node_modules (works offline)
const vendor = { 'marked.js': 'marked/lib/marked.umd.js', 'purify.js': 'dompurify/dist/purify.min.js' };
for (const [name, file] of Object.entries(vendor)) {
  app.get(`/vendor/${name}`, (req, res) => res.sendFile(path.join(config.root, 'node_modules', file)));
}

// Example questions for the buttons under the chat (written during ingest)
app.get('/api/examples', async (req, res) => {
  res.json(await loadExamples());
});

// Retrieval only (no API key needed)
app.post('/api/search', async (req, res) => {
  try {
    const results = await search(req.body.question || '');
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Full RAG answer, streamed to the browser as plain text lines of JSON (NDJSON)
app.post('/api/ask', async (req, res) => {
  const question = (req.body.question || '').trim();
  if (!question) return res.status(400).json({ error: 'question is required' });

  // Earlier turns of this chat, sent by the browser so follow-up questions work.
  const history = (Array.isArray(req.body.history) ? req.body.history : [])
    .filter((h) => h && typeof h.question === 'string' && typeof h.answer === 'string')
    .slice(-3)
    .map((h) => ({ question: h.question.slice(0, 1000), answer: h.answer.slice(0, 4000) }));

  res.setHeader('Content-Type', 'application/x-ndjson');
  const send = (obj) => res.write(JSON.stringify(obj) + '\n');
  try {
    const { sources, searchQuery, listOf } = await ask(
      question,
      (text) => send({ type: 'text', text }),
      history,
      (status) => send({ type: 'status', status }), // progress shown while waiting
    );
    send({ type: 'sources', sources, searchQuery, listOf });
  } catch (err) {
    const hint = /authentication|API key not valid|API_KEY_INVALID/i.test(err.message)
      ? ` — add a valid ${keyName()} to your .env file and restart (or tick "Search only").`
      : /model/i.test(err.message) && /not found|invalid|format/i.test(err.message)
        ? ` — check AI_MODEL in your .env file (it must be a ${providerName()} model name).`
        : '';
    send({ type: 'error', error: err.message + hint });
  }
  res.end();
});

app.listen(config.port, config.host, () => {
  console.log(`TestDocs GPT running at http://localhost:${config.port}`);
  if (config.host === '127.0.0.1' || config.host === 'localhost') {
    console.log('Only reachable from this computer.');
  } else {
    console.log(`WARNING: listening on ${config.host}, so other devices on your network can use it (and your API credit).`);
  }
  console.log(`Answers by ${providerName()} (${config.aiModel}).`);
  if (!process.env[keyName()]) {
    console.log(`Note: ${keyName()} is not set in .env — search works, answers will fail.`);
  }
});
