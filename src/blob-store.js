// Files uploaded on the Vercel site live in a private Vercel Blob store, because a Vercel
// function can't keep files on its own disk. Two kinds of blobs:
//   testdocs/files/<name>    the uploaded file itself (kept so it can be indexed again)
//   testdocs/uploads.json    its chunks and vectors (merged into the search index) and
//                            the example questions written for it
// Turned on by BLOB_READ_WRITE_TOKEN, which Vercel sets when a Blob store is connected.
// Without it (on your computer) uploads go into docs/ instead.
import { get, put, del, BlobPreconditionFailedError } from '@vercel/blob';
import { encodeItem } from './vector-codec.js';

const INDEX = 'testdocs/uploads.json';
const FILES = 'testdocs/files/';
const CHECK_EVERY_MS = 3000; // how often a warm server looks for uploads made by another one

export const blobEnabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

const EMPTY = { etag: null, items: [], examples: {} };
let cache = { ...EMPTY, checked: 0 };

async function fetchIndex(ifNoneMatch) {
  const res = await get(INDEX, { access: 'private', useCache: false, ...(ifNoneMatch && { ifNoneMatch }) });
  if (!res) return EMPTY;
  if (res.statusCode === 304) return null; // unchanged
  const data = JSON.parse(await new Response(res.stream).text());
  return { etag: res.blob.etag, items: data.items || [], examples: data.examples || {} };
}

// Chunks of every uploaded file (and their example questions), re-read only when the blob changed
export async function uploadedItems() {
  if (!blobEnabled()) return EMPTY;
  if (Date.now() - cache.checked > CHECK_EVERY_MS) {
    const fresh = await fetchIndex(cache.etag);
    cache = { ...(fresh || cache), checked: Date.now() };
  }
  return cache;
}

// Change the upload index safely when two uploads happen at once: write only if nobody
// changed it since we read it, else read again and retry
async function updateIndex(change) {
  for (let attempt = 0; ; attempt++) {
    const current = await fetchIndex();
    const { items, examples } = change(current);
    try {
      const saved = await put(INDEX, JSON.stringify({ items, examples }), {
        access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true,
        cacheControlMaxAge: 60, ...(current.etag && { ifMatch: current.etag }),
      });
      cache = { etag: saved.etag, items, examples, checked: Date.now() };
      return;
    } catch (err) {
      if (attempt >= 4 || !(err instanceof BlobPreconditionFailedError)) throw err;
    }
  }
}

export async function saveUpload(file, buffer, chunks) {
  await put(FILES + file, buffer, { access: 'private', addRandomSuffix: false, allowOverwrite: true });
  await updateIndex(({ items, examples }) => ({ items: [...items.filter((c) => c.file !== file), ...chunks.map(encodeItem)], examples }));
}

export async function deleteUpload(file) {
  await updateIndex(({ items, examples }) => {
    const { [file]: _gone, ...rest } = examples;
    return { items: items.filter((c) => c.file !== file), examples: rest };
  });
  await del(FILES + file).catch(() => {}); // already gone is fine
}

// change(examples) -> the new examples object
export async function updateExamples(change) {
  await updateIndex(({ items, examples }) => ({ items, examples: change(examples) }));
}
