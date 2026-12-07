// Vercel mode: uploads go to Blob (faked here in memory) and are merged with the
// built-in index from the deploy. Built-in files can't be deleted from the page.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import path from 'node:path';

const blobs = new Map(); // pathname -> { body, etag }
let version = 0;
vi.mock('@vercel/blob', () => {
  class BlobPreconditionFailedError extends Error {}
  return {
    BlobPreconditionFailedError,
    get: async (pathname, { ifNoneMatch } = {}) => {
      const b = blobs.get(pathname);
      if (!b) return null;
      if (ifNoneMatch === b.etag) return { statusCode: 304, stream: null, blob: { etag: b.etag } };
      return { statusCode: 200, stream: new Response(b.body).body, blob: { etag: b.etag } };
    },
    put: async (pathname, body, { ifMatch } = {}) => {
      if (ifMatch && blobs.get(pathname)?.etag !== ifMatch) throw new BlobPreconditionFailedError();
      const etag = `"${++version}"`;
      blobs.set(pathname, { body, etag });
      return { pathname, etag };
    },
    del: async (pathname) => { blobs.delete(pathname); },
  };
});
// Uploads skip the embedding model: any vector will do for these checks
vi.mock('../../src/embeddings.js', () => ({
  embed: async (texts) => texts.map(() => [1, 0, 0]),
  cosineSimilarity: () => 0,
}));

// No AI in tests: example questions come from the sheet itself
vi.mock('../../src/llm.js', () => ({
  complete: async () => { throw new Error('no AI in tests'); },
  providerName: () => 'Test AI',
}));

let store;
let uploads;
beforeAll(async () => {
  process.env.INDEX_FILE = path.resolve('tests/fixtures/other-project/index.json');
  process.env.BLOB_READ_WRITE_TOKEN = 'test-token';
  store = await import('../../src/vector-store.js');
  uploads = await import('../../src/uploads.js');
});

describe('uploads on Vercel (Blob)', () => {
  it('starts with the built-in files only, which cannot be deleted', async () => {
    const files = await store.listFiles();
    expect(files.map((f) => f.name).sort()).toEqual(['shop-cart.csv', 'shop-checkout.csv', 'shop-requirements.csv']);
    expect(files.every((f) => f.builtIn)).toBe(true);
    await expect(uploads.removeFile('shop-cart.csv')).rejects.toThrow(/comes with the app/);
  });

  it('an uploaded file is saved to Blob and searchable right away', async () => {
    const result = await uploads.addFile('payments.csv', Buffer.from('ID,Title,Status\nPAY-1,Pay by card,Failed\nPAY-2,Refund,Passed'));
    expect(result).toEqual({ name: 'payments.csv', chunks: 2, sources: ['payments.csv'] });
    expect(blobs.has('testdocs/files/payments.csv')).toBe(true);
    const ids = (await store.loadIndex()).map((c) => c.id);
    expect(ids).toContain('payments.csv#PAY-1');
    expect((await store.listFiles()).find((f) => f.name === 'payments.csv')).toMatchObject({ chunks: 2, builtIn: false });
  });

  it('uploading a file with a built-in name replaces it', async () => {
    await uploads.addFile('shop-cart.csv', Buffer.from('ID,Title\nCART-9,Empty cart'));
    const cart = (await store.loadIndex()).filter((c) => c.source === 'shop-cart.csv').map((c) => c.id);
    expect(cart).toEqual(['shop-cart.csv#CART-9']);
    expect((await store.listFiles()).find((f) => f.name === 'shop-cart.csv').builtIn).toBe(false);
  });

  it('writes example questions about an uploaded file, newest first', async () => {
    const result = await uploads.writeFileExamples('payments.csv');
    expect(result.byAI).toBe(false);
    expect(result.questions).toEqual(expect.arrayContaining(['What does PAY-1 check?', 'Which Payment test cases failed?']));
    const { loadExamples } = await import('../../src/examples.js');
    const files = (await store.listFiles()).map((f) => f.name);
    expect((await loadExamples(files)).files[0]).toEqual({ file: 'payments.csv', questions: result.questions });
  });

  it('deleting an upload removes it from Blob and the index', async () => {
    await uploads.removeFile('payments.csv');
    const { loadExamples } = await import('../../src/examples.js');
    expect((await loadExamples()).files.map((f) => f.file)).not.toContain('payments.csv');
    expect(blobs.has('testdocs/files/payments.csv')).toBe(false);
    expect((await store.loadIndex()).some((c) => c.source === 'payments.csv')).toBe(false);
  });
});
