// Run with: npm start   then open http://localhost:3000
import express from 'express';
import path from 'node:path';
import { config } from './config.js';
import { ask } from './rag.js';
import { search } from './vector-store.js';
import { loadExamples } from './examples.js';

const app = express();
app.use(express.json());
app.use(express.static(path.join(config.root, 'public')));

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

  res.setHeader('Content-Type', 'application/x-ndjson');
  const send = (obj) => res.write(JSON.stringify(obj) + '\n');
  try {
    const { sources } = await ask(question, (text) => send({ type: 'text', text }));
    send({ type: 'sources', sources });
  } catch (err) {
    const hint = /authentication/i.test(err.message)
      ? ' — add ANTHROPIC_API_KEY to your .env file and restart (or tick "Search only").'
      : '';
    send({ type: 'error', error: err.message + hint });
  }
  res.end();
});

app.listen(config.port, () => {
  console.log(`TestDocs GPT running at http://localhost:${config.port}`);
  if (!process.env.ANTHROPIC_API_KEY) {
    console.log('Note: ANTHROPIC_API_KEY is not set in .env — search works, answers will fail.');
  }
});
