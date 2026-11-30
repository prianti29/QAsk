// STEP 3 of RAG: EMBED — turn text into vectors (lists of numbers).
//
// Texts with similar MEANING get similar vectors, even if they use different words.
// e.g. "user can't sign in" is close to "login failure".
// This model runs locally on your CPU (downloaded once, ~25 MB).
import { pipeline, env } from '@huggingface/transformers';
import path from 'node:path';
import { config } from './config.js';

env.cacheDir = path.join(config.root, '.cache');

let extractor = null;

async function getExtractor() {
  if (!extractor) {
    extractor = await pipeline('feature-extraction', config.embeddingModel, { dtype: 'fp32' });
  }
  return extractor;
}

// Returns an array of vectors, one per input text.
export async function embed(texts) {
  const model = await getExtractor();
  const output = await model(texts, { pooling: 'mean', normalize: true });
  return output.tolist();
}

// Cosine similarity: 1.0 = same meaning, 0 = unrelated.
// Vectors are already normalized, so this is just a dot product.
export function cosineSimilarity(a, b) {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}
