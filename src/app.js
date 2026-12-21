// The web app (routes). src/server.js starts it locally; on Vercel, api/index.js serves it.
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.js';
import { ask } from './rag.js';
import { search, listFiles, withScope } from './vector-store.js';
import { addFile, removeFile, writeFileExamples, UploadError, MAX_UPLOAD_BYTES } from './uploads.js';
import { SUPPORTED } from './loaders.js';
import { loadExamples } from './examples.js';
import { keyName, providerName, isBusyError, rejectedFallback } from './llm.js';
import { compareSources, CompareError } from './compare.js';
import { importGoogleSheet } from './google-sheets.js';

const app = express();
// On Vercel the visitor's IP address arrives from its proxy (X-Forwarded-For)
if (process.env.VERCEL) app.set('trust proxy', 1);
app.use(express.json());
app.use(express.static(path.join(config.root, 'public')));
// Markdown renderer + HTML sanitizer for the chat page, served from node_modules (works offline).
// On Vercel the build copies them to public/vendor instead.
const vendor = { 'marked.js': 'marked/lib/marked.umd.js', 'purify.js': 'dompurify/dist/purify.min.js' };
for (const [name, file] of Object.entries(vendor)) {
  app.get(`/vendor/${name}`, (req, res) => res.sendFile(path.join(config.root, 'node_modules', file)));
}

// Example questions for the buttons under the chat (written during ingest)
app.get('/api/examples', async (req, res) => {
  const files = await listFiles();
  res.json(await loadExamples(files.map((f) => f.name)));
});

// With APP_PASSWORD set, search and answers need it (sent by the page as x-app-password).
// Compared as hashes so the check takes the same time for every guess.
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();
function requirePassword(req, res, next) {
  if (!config.appPassword) return next();
  if (crypto.timingSafeEqual(hash(req.get('x-app-password') || ''), hash(config.appPassword))) return next();
  res.status(401).json({ error: 'Password required' });
}

// ---- Limits per visitor (IP address) ------------------------------------------
// The reply is one JSON line, so both the chat (which reads /api/ask line by line)
// and the other routes (which read { error }) show the message.
const tooMany = (message) => (req, res) => res.status(429).type('application/json')
  .send(JSON.stringify({ type: 'error', error: message }) + '\n');

// Slows down password guessing: only wrong passwords (401) count.
const passwordLimit = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  requestWasSuccessful: (req, res) => res.statusCode !== 401,
  skipSuccessfulRequests: true,
  handler: tooMany('Too many wrong passwords. Please wait 15 minutes and try again.'),
});
const guard = [passwordLimit, requirePassword];

// Every answer spends API credit, so each visitor gets ASK_PER_MINUTE questions a minute.
const askLimit = config.askPerMinute > 0
  ? rateLimit({
    windowMs: 60_000,
    limit: config.askPerMinute,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: tooMany('Too many questions in a short time. Please wait a minute and try again.'),
  })
  : (req, res, next) => next();

// Unexpected errors: the full details go to the server log, the browser gets a short message.
function serverError(res, err, what) {
  console.error(`Error ${what}:`, err);
  res.status(500).json({ error: `Something went wrong ${what}. Please try again.` });
}

// Retrieval only (no API key needed)
app.post('/api/search', guard, async (req, res) => {
  try {
    // files: the documents the chat is limited to (none = all)
    const results = await withScope(req.body.files, () => search(req.body.question || ''));
    res.json(results);
  } catch (err) {
    serverError(res, err, 'searching the documents');
  }
});

// Full RAG answer, streamed to the browser as plain text lines of JSON (NDJSON)
app.post('/api/ask', guard, askLimit, async (req, res) => {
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
    // files: the documents the chat is limited to (none = all)
    const { sources, searchQuery, listOf } = await withScope(req.body.files, () => ask(
      question,
      (text) => send({ type: 'text', text }),
      history,
      (status) => send({ type: 'status', status }), // progress shown while waiting
      // The AI was busy: the page clears the half-written answer, which starts again
      () => send({ type: 'restart', status: `${providerName()} is busy, trying again…` }),
    ));
    send({ type: 'sources', sources, searchQuery, listOf });
  } catch (err) {
    if (isBusyError(err)) {
      // The backup model would have helped here, had the provider still accepted it
      const fallback = rejectedFallback();
      send({
        type: 'error',
        error: `${providerName()} is very busy right now (high demand at the AI provider). Please try again in a minute.`
          + (fallback ? ` The backup model "${fallback}" could not help: ${providerName()} no longer accepts it, so update AI_FALLBACK_MODEL in your .env file and restart.` : ''),
      });
      return res.end();
    }
    // Full details stay in the server log; the browser gets a short message without them
    console.error('Error answering a question:', err);
    const error = /authentication|API key not valid|API_KEY_INVALID/i.test(err.message)
      ? `${providerName()} rejected the API key: add a valid ${keyName()} to your .env file and restart (or tick "Search only").`
      : /model/i.test(err.message) && /not found|invalid|format/i.test(err.message)
        ? `${providerName()} did not accept the model: check AI_MODEL in your .env file (it must be a ${providerName()} model name).`
        : 'Something went wrong while answering. Please try again.';
    send({ type: 'error', error });
  }
  res.end();
});

// ---- Documents: list, upload, delete ----------------------------------------
app.get('/api/files', guard, async (req, res) => {
  res.json({ files: await listFiles(), supported: SUPPORTED, maxBytes: MAX_UPLOAD_BYTES });
});

// The page sends the file's bytes as the body and its name in x-file-name (URI-encoded)
app.post('/api/files', guard, express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES }), async (req, res) => {
  try {
    const name = decodeURIComponent(req.get('x-file-name') || '');
    res.json(await addFile(name, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)));
  } catch (err) {
    if (err instanceof UploadError) return res.status(400).json({ error: err.message });
    serverError(res, err, 'uploading the file');
  }
});

// Example questions about one file (asked by the page right after an upload).
// The AI writes them, so each call counts as a question (askLimit).
app.post('/api/files/:name/examples', guard, askLimit, async (req, res) => {
  try {
    res.json(await writeFileExamples(req.params.name));
  } catch (err) {
    if (err instanceof UploadError) return res.status(400).json({ error: err.message });
    serverError(res, err, 'writing example questions');
  }
});

// Import a Google Sheet shared as "Anyone with the link": { url } -> like an upload
app.post('/api/import/google-sheet', guard, async (req, res) => {
  try {
    res.json(await importGoogleSheet(req.body?.url));
  } catch (err) {
    if (err instanceof UploadError) return res.status(400).json({ error: err.message });
    serverError(res, err, 'importing the Google Sheet');
  }
});

// Compare two test runs (two sheets with the same test case IDs): { before, after } sheet names
app.post('/api/compare', guard, async (req, res) => {
  try {
    res.json(await compareSources(req.body?.before, req.body?.after));
  } catch (err) {
    if (err instanceof CompareError) return res.status(400).json({ error: err.message });
    serverError(res, err, 'comparing the test runs');
  }
});

app.delete('/api/files/:name', guard, async (req, res) => {
  try {
    await removeFile(req.params.name);
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof UploadError) return res.status(400).json({ error: err.message });
    serverError(res, err, 'deleting the file');
  }
});

// A file over the size limit
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: `The file is too big: the limit is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.` });
  }
  next(err);
});

export default app;
