// How vectors are saved: the bytes of a Float32Array, as base64 text. 384 numbers take
// 2,048 characters instead of ~7,500 as a JSON list (the sample index went from 19 MB to 7 MB)
// and loads faster. Indexes saved before this (JSON lists) still load.

export function encodeVector(vector) {
  if (typeof vector === 'string') return vector; // already encoded
  const floats = vector instanceof Float32Array ? vector : Float32Array.from(vector);
  return Buffer.from(floats.buffer, floats.byteOffset, floats.byteLength).toString('base64');
}

export function decodeVector(vector) {
  if (typeof vector !== 'string') return Float32Array.from(vector);
  const bytes = Buffer.from(vector, 'base64');
  // Copy into its own buffer: Buffer.from may share a pool whose offset isn't 4-byte aligned
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

// A chunk ready for JSON: same fields, vector encoded
export const encodeItem = (item) => (item.vector == null ? item : { ...item, vector: encodeVector(item.vector) });
