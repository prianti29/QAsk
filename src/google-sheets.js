// Import a Google Sheet by its link, instead of downloading it and uploading the file.
// The sheet must be shared as "Anyone with the link can view": Google then serves it as an
// .xlsx file (every tab), which is indexed like an upload. Importing again replaces it,
// so the chat always uses the sheet's latest results.
// Only links to docs.google.com spreadsheets are fetched: the URL that is fetched is built
// here from the sheet's ID, never taken as given.
import { addFile, UploadError, MAX_UPLOAD_BYTES } from './uploads.js';

const SHEET_ID = /^https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{20,100})(?:[/?#]|$)/;

export function sheetIdFrom(link) {
  const id = String(link || '').trim().match(SHEET_ID)?.[1];
  if (!id) throw new UploadError('Paste the link of a Google Sheet (https://docs.google.com/spreadsheets/d/…).');
  return id;
}

// The file name Google gives the export ("Login tests.xlsx"), else one made from the ID
export function exportName(contentDisposition, id) {
  const header = String(contentDisposition || '');
  const encoded = header.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  let name = '';
  try {
    name = encoded ? decodeURIComponent(encoded) : header.match(/filename="([^"]+)"/i)?.[1] || '';
  } catch { /* a malformed name: use the ID */ }
  name = name.replace(/\.xlsx$/i, '').trim();
  return `${name || `google-sheet-${id.slice(0, 8)}`}.xlsx`;
}

// fetchImpl: for tests
export async function importGoogleSheet(link, fetchImpl = fetch) {
  const id = sheetIdFrom(link);
  let res;
  try {
    res = await fetchImpl(`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`, {
      redirect: 'follow',
      signal: AbortSignal.timeout(60_000), // the page waits for this: don't hang forever
    });
  } catch (err) {
    throw new UploadError(`Could not reach Google Sheets: ${err.message}`);
  }
  // A private sheet sends a sign-in page (HTML) or 401/403/404 instead of the file
  const type = res.headers.get('content-type') || '';
  if (!res.ok || type.includes('text/html')) {
    throw new UploadError(res.status === 404
      ? 'That Google Sheet was not found. Check the link.'
      : 'Could not open that Google Sheet. In Google Sheets choose Share → General access → "Anyone with the link" (Viewer), then try again.');
  }
  const size = Number(res.headers.get('content-length') || 0);
  if (size > MAX_UPLOAD_BYTES) throw new UploadError(`The sheet is too big: the limit is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_UPLOAD_BYTES) throw new UploadError(`The sheet is too big: the limit is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
  return addFile(exportName(res.headers.get('content-disposition'), id), buffer);
}
