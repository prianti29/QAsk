// KEYWORD SEARCH (BM25) — the classic search-engine algorithm.
//
// Meaning-based (vector) search is great at "user blocked after wrong passwords"
// ≈ "account locked after 5 attempts", but weak at EXACT values: IDs like
// TC_LF_003, codes like P0, specific words like "approved".
// BM25 scores a chunk higher when:
//   - it contains the question's words (more often = better, with diminishing returns)
//   - those words are RARE across all chunks ("P0" matters more than "test")
//   - the chunk is short (a match in a short chunk is more focused)

const STOPWORDS = new Set((
  'a an and are as at be but by can do does for from has have how i if in into is it its ' +
  'me my no not of on or our should so than that the their them then there these they this ' +
  'to was we what when where which who whom why will with would you your give tell show list ' +
  'any all about'
).split(' '));

// Plurals match singulars: "payments" -> "payment", "scenarios" -> "scenario".
// Not for short words, "-ss" words ("pass") or "-us"/"-is" words ("status", "this").
const singular = (t) => (t.length > 3 && /[^su]s$/.test(t) && !/is$/.test(t) ? t.slice(0, -1) : t);

// "Which scenarios have priority P0?" -> ["scenario", "priority", "p0"]
// Underscores are kept so IDs like tc_lf_003 stay one token.
export function tokenize(text) {
  return (text.toLowerCase().match(/[a-z0-9_]+/g) || [])
    .filter((t) => !STOPWORDS.has(t) && (t.length > 1 || /\d/.test(t)))
    .map(singular);
}

export class BM25 {
  constructor(texts, { k1 = 1.2, b = 0.75 } = {}) {
    this.k1 = k1;
    this.b = b;
    this.docs = texts.map((t) => {
      const tf = new Map(); // term -> how many times it appears in this chunk
      const tokens = tokenize(t);
      for (const tok of tokens) tf.set(tok, (tf.get(tok) || 0) + 1);
      return { tf, length: tokens.length };
    });
    this.avgLength = this.docs.reduce((s, d) => s + d.length, 0) / (this.docs.length || 1);

    // Document frequency: in how many chunks does each term appear?
    const df = new Map();
    for (const d of this.docs) for (const term of d.tf.keys()) df.set(term, (df.get(term) || 0) + 1);
    // IDF: rare terms get a high weight, common terms a low one
    const n = this.docs.length;
    this.idf = new Map([...df].map(([term, f]) => [term, Math.log(1 + (n - f + 0.5) / (f + 0.5))]));
  }

  // Returns one score per chunk (0 = no query word found).
  score(query) {
    const terms = [...new Set(tokenize(query))];
    return this.docs.map((d) => {
      let s = 0;
      for (const term of terms) {
        const f = d.tf.get(term);
        if (!f) continue;
        const norm = this.k1 * (1 - this.b + this.b * (d.length / this.avgLength));
        s += this.idf.get(term) * ((f * (this.k1 + 1)) / (f + norm));
      }
      return s;
    });
  }
}
