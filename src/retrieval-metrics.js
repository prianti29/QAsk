// The arithmetic behind retrieval-eval.js. Chunk IDs look like "opencart-login.csv#TC_LF_012".

// Labels may use a range: "login.csv#TC_LF_001..TC_LF_003" -> the 3 chunk IDs
export function expandIds(labels) {
  return labels.flatMap((label) => {
    const range = label.match(/^(.*#)(.*?)(\d+)\.\.\2(\d+)$/);
    if (!range) return [label];
    const [, file, prefix, first, last] = range;
    const count = Number(last) - Number(first) + 1;
    if (count < 1) throw new Error(`Range runs backwards: ${label}`);
    return Array.from({ length: count }, (_, i) =>
      `${file}${prefix}${String(Number(first) + i).padStart(first.length, '0')}`);
  });
}

export const missing = (expected, found) => expected.filter((id) => !found.includes(id));

// Share of the expected chunks that were found (0–1)
export const recall = (expected, found) => 1 - missing(expected, found).length / expected.length;

// 1 / position of the first expected chunk: 1 when it is on top, 0.5 when second, 0 when absent.
// The mean over all questions is the MRR (mean reciprocal rank).
export function reciprocalRank(expected, ranked) {
  const position = ranked.findIndex((id) => expected.includes(id));
  return position < 0 ? 0 : 1 / (position + 1);
}

export const mean = (numbers) => numbers.reduce((sum, n) => sum + n, 0) / numbers.length;
