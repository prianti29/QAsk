// Importing a Google Sheet by link. Google is faked: no network, and addFile is mocked
// so nothing is written to the index.
import { describe, it, expect, vi } from 'vitest';

const added = [];
vi.mock('../../src/uploads.js', () => {
  class UploadError extends Error {}
  return {
    UploadError,
    MAX_UPLOAD_BYTES: 1000,
    addFile: async (name, buffer) => { added.push({ name, size: buffer.length }); return { name, chunks: 3 }; },
  };
});
const { sheetIdFrom, exportName, importGoogleSheet } = await import('../../src/google-sheets.js');

const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-xyz';
const LINK = `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`;

const fakeFetch = (status, headers, body = 'xlsx bytes') => vi.fn(async () => new Response(body, { status, headers }));

describe('sheetIdFrom', () => {
  it.each([LINK, `https://docs.google.com/spreadsheets/d/${ID}`, `https://docs.google.com/spreadsheets/u/1/d/${ID}/view?usp=sharing`])(
    'reads the ID from %s', (link) => expect(sheetIdFrom(link)).toBe(ID));

  it.each(['', 'not a link', `http://docs.google.com/spreadsheets/d/${ID}`, `https://evil.example/spreadsheets/d/${ID}`,
    `https://docs.google.com.evil.example/spreadsheets/d/${ID}`, 'https://docs.google.com/document/d/abc'])(
    'refuses "%s"', (link) => expect(() => sheetIdFrom(link)).toThrow(/Google Sheet/));
});

describe('exportName', () => {
  it('uses the UTF-8 name Google sends', () => {
    expect(exportName(`attachment; filename="x.xlsx"; filename*=UTF-8''Login%20tests%20%E2%80%93%20run%202.xlsx`, ID)).toBe('Login tests – run 2.xlsx');
  });
  it('uses the plain name', () => expect(exportName('attachment; filename="Sprint 5.xlsx"', ID)).toBe('Sprint 5.xlsx'));
  it('makes one from the ID without a header', () => expect(exportName(null, ID)).toBe('google-sheet-1AbCdEfG.xlsx'));
});

describe('importGoogleSheet', () => {
  it('downloads the sheet as .xlsx from its ID and adds it like an upload', async () => {
    const fetch = fakeFetch(200, { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': 'attachment; filename="Regression.xlsx"' });
    expect(await importGoogleSheet(LINK, fetch)).toEqual({ name: 'Regression.xlsx', chunks: 3 });
    expect(fetch).toHaveBeenCalledWith(`https://docs.google.com/spreadsheets/d/${ID}/export?format=xlsx`, expect.anything());
    expect(added.at(-1)).toEqual({ name: 'Regression.xlsx', size: 10 });
  });

  it('explains how to share a private sheet (Google sends a sign-in page)', async () => {
    await expect(importGoogleSheet(LINK, fakeFetch(200, { 'content-type': 'text/html' }, '<html>'))).rejects.toThrow(/Anyone with the link/);
    await expect(importGoogleSheet(LINK, fakeFetch(401, {}))).rejects.toThrow(/Anyone with the link/);
  });

  it('says when the sheet does not exist', async () => {
    await expect(importGoogleSheet(LINK, fakeFetch(404, {}))).rejects.toThrow(/not found/);
  });

  it('refuses a sheet over the size limit', async () => {
    await expect(importGoogleSheet(LINK, fakeFetch(200, { 'content-type': 'application/octet-stream' }, 'x'.repeat(1001)))).rejects.toThrow(/too big/);
  });

  it('reports a network failure', async () => {
    await expect(importGoogleSheet(LINK, vi.fn(async () => { throw new Error('offline'); }))).rejects.toThrow(/Could not reach Google Sheets: offline/);
  });
});
