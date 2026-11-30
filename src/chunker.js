// STEP 2 of RAG: CHUNK — split long documents into small overlapping pieces.
//
// Why? A whole document is too big and too broad to match one question well.
// Small chunks let us find the exact paragraph that answers the question.
// Overlap makes sure a sentence cut at a boundary still appears whole in one chunk.

export function chunkText(text, chunkSize, overlap) {
  // Split on paragraphs first so chunks follow the document's natural structure.
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const chunks = [];
  let current = '';

  for (const para of paragraphs) {
    if ((current + '\n\n' + para).length <= chunkSize) {
      current = current ? current + '\n\n' + para : para;
      continue;
    }
    if (current) chunks.push(current);

    if (para.length <= chunkSize) {
      // Start the next chunk with the tail of the previous one (the overlap).
      // (drop the first partial word so the chunk starts cleanly)
      const tail = current.slice(-overlap).replace(/^\S*\s+/, '');
      current = tail ? tail + '\n\n' + para : para;
    } else {
      // A single huge paragraph: cut it into fixed windows.
      for (let i = 0; i < para.length; i += chunkSize - overlap) {
        chunks.push(para.slice(i, i + chunkSize));
      }
      current = '';
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
