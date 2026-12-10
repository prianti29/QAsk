// Small helpers for the indexed rows (chunks) shared by the question-answering modules.
import { chunksFromSource, listSources } from './vector-store.js';

// "opencart-login.csv#TC_LF_001" -> "TC_LF_001"
export const keyOf = (chunk) => chunk.id.split('#')[1].toUpperCase();
export const allRows = async () => (await Promise.all((await listSources()).map(chunksFromSource))).flat();
export const bySource = (chunks) => {
  const map = new Map();
  for (const c of chunks) map.set(c.source, [...(map.get(c.source) || []), c]);
  return map;
};
