// Add or remove one document from the page, without re-indexing everything:
// only the new file is loaded, chunked and embedded.
// On your computer the file goes into docs/ and its chunks into data/index.json, so
// `npm run ingest` later gives the same result. On Vercel both go to Blob (blob-store.js).
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { loadFile, isSupported, SUPPORTED } from './loaders.js';
import { toChunks, embedChunks } from './indexer.js';
import { readBaseIndex, saveIndex, fileOf, listFiles, loadIndex } from './vector-store.js';
import { blobEnabled, saveUpload, deleteUpload } from './blob-store.js';
import { writeExamples, fallbackExamples, setFileExamples } from './examples.js';
import { getLayout } from './layout.js';

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // Vercel functions accept up to 4.5 MB per request

export class UploadError extends Error {}

// A plain file name: no folders, no hidden files, no odd characters
export function cleanName(name) {
  const base = path.basename(String(name || '').replace(/\\/g, '/')).replace(/[^\p{L}\p{N} ._()-]/gu, '_').trim();
  if (!base || base.startsWith('.')) throw new UploadError('The file needs a name.');
  if (!isSupported(base)) throw new UploadError(`"${base}" is not a supported file type. Supported: ${SUPPORTED.join(' ')}`);
  return base;
}

export async function addFile(name, buffer) {
  const file = cleanName(name);
  if (!buffer?.length) throw new UploadError(`"${file}" is empty.`);
  if (process.env.VERCEL && !blobEnabled()) {
    throw new UploadError('Uploads on this site need a Vercel Blob store: in Vercel open Storage → Create Database → Blob (Private), connect it to this project and redeploy.');
  }
  let docs;
  try {
    docs = await loadFile(file, buffer);
  } catch (err) {
    throw new UploadError(`Could not read "${file}": ${err.message}`);
  }
  const chunks = toChunks(docs.filter((d) => d.records?.length || d.text));
  if (!chunks.length) throw new UploadError(`No text found in "${file}" (a scanned PDF or an image has no text to read).`);
  await embedChunks(chunks);

  if (blobEnabled()) {
    await saveUpload(file, buffer, chunks);
  } else {
    await fs.mkdir(config.docsDir, { recursive: true });
    await fs.writeFile(path.join(config.docsDir, file), buffer);
    const items = (await readBaseIndex()).filter((item) => fileOf(item) !== file);
    await saveIndex([...items, ...chunks]);
  }
  return { name: file, chunks: chunks.length, sources: [...new Set(chunks.map((c) => c.source))] };
}

export async function removeFile(name) {
  const file = path.basename(String(name || ''));
  const known = (await listFiles()).find((f) => f.name === file);
  if (!known) throw new UploadError(`"${file}" is not in the index.`);
  if (known.builtIn) {
    throw new UploadError(`"${file}" comes with the app (docs/ on GitHub). Delete it there and push to remove it.`);
  }
  if (blobEnabled()) {
    await deleteUpload(file);
  } else {
    await fs.rm(path.join(config.docsDir, file), { force: true });
    await saveIndex((await readBaseIndex()).filter((item) => fileOf(item) !== file));
    await setFileExamples(file, null);
  }
}

// Example questions about one indexed file, for the buttons on the page. Written by the AI;
// without one (no key, or busy) simple ones are made from the sheet's IDs and columns.
export async function writeFileExamples(name) {
  const file = path.basename(String(name || ''));
  const chunks = (await loadIndex()).filter((item) => fileOf(item) === file);
  if (!chunks.length) throw new UploadError(`"${file}" is not in the index.`);
  let questions;
  let byAI = true;
  try {
    questions = await writeExamples(chunks);
  } catch {
    questions = fallbackExamples(chunks, await getLayout());
    byAI = false;
  }
  await setFileExamples(file, questions);
  return { file, questions, byAI };
}
