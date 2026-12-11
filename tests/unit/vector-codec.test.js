// Vectors are saved as base64 Float32 bytes; indexes saved earlier (JSON number lists) still load.
import { describe, it, expect } from 'vitest';
import { encodeVector, decodeVector, encodeItem } from '../../src/vector-codec.js';

describe('vector codec', () => {
  const vector = [0.125, -0.5, 0.75, 1, -1, 0];

  it('round-trips a vector through base64', () => {
    const text = encodeVector(vector);
    expect(typeof text).toBe('string');
    expect(Array.from(decodeVector(text))).toEqual(vector);
  });

  it('is over 3x smaller than a JSON list for a real-sized vector', () => {
    const real = Array.from({ length: 384 }, (_, i) => Math.sin(i) / 7);
    expect(encodeVector(real).length).toBe(2048);
    expect(JSON.stringify(real).length).toBeGreaterThan(3 * 2048);
  });

  it('loads vectors saved before (JSON lists) and Float32Arrays', () => {
    expect(decodeVector(vector)).toBeInstanceOf(Float32Array);
    expect(Array.from(decodeVector(vector))).toEqual(vector);
    expect(Array.from(decodeVector(encodeVector(Float32Array.from(vector))))).toEqual(vector);
  });

  it('leaves an encoded vector as it is', () => {
    const text = encodeVector(vector);
    expect(encodeVector(text)).toBe(text);
  });

  it('decodes a slice that is not 4-byte aligned in its buffer', () => {
    const text = encodeVector(vector);
    const padded = Buffer.concat([Buffer.from([1]), Buffer.from(text)]).subarray(1).toString();
    expect(Array.from(decodeVector(padded))).toEqual(vector);
  });

  it('encodes a chunk without changing its other fields or the original', () => {
    const item = { id: 'a.csv#TC_1', text: 'x', vector };
    const saved = encodeItem(item);
    expect(saved).toMatchObject({ id: 'a.csv#TC_1', text: 'x' });
    expect(typeof saved.vector).toBe('string');
    expect(item.vector).toBe(vector);
    expect(encodeItem({ id: 'b' })).toEqual({ id: 'b' });
  });
});
