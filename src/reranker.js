// Optional second pass over search results (RERANK=1 in .env).
//
// The embedding model turns the question and each chunk into vectors SEPARATELY, so it only
// sees roughly what each one is about. A cross-encoder reads the question and one chunk
// TOGETHER and scores how well that chunk answers it: slower, but more exact. So hybrid
// search picks a pool of candidates quickly, and the cross-encoder puts the best ones first.
// Runs locally on the CPU, like the embeddings (downloaded once, ~23 MB).
import { AutoTokenizer, AutoModelForSequenceClassification, env } from '@huggingface/transformers';
import path from 'node:path';
import { config } from './config.js';

env.cacheDir = path.join(config.root, '.cache');

let loaded = null;
function getModel() {
  loaded ??= Promise.all([
    AutoTokenizer.from_pretrained(config.rerankModel),
    AutoModelForSequenceClassification.from_pretrained(config.rerankModel, { dtype: 'fp32' }),
  ]).catch((err) => {
    loaded = null; // try again next time (e.g. the download failed)
    throw err;
  });
  return loaded;
}

// One relevance score per text: higher = answers the question better.
export async function rerankScores(question, texts) {
  if (!texts.length) return [];
  const [tokenizer, model] = await getModel();
  const inputs = tokenizer(new Array(texts.length).fill(question), {
    text_pair: texts,
    padding: true,
    truncation: true,
  });
  const { logits } = await model(inputs);
  return Array.from(logits.data);
}

// The chunks sorted best-first by the cross-encoder; each gets a `rerank` score.
export async function rerank(question, chunks) {
  const scores = await rerankScores(question, chunks.map((c) => c.text));
  return chunks
    .map((c, i) => ({ ...c, rerank: scores[i] }))
    .sort((a, b) => b.rerank - a.rerank);
}
