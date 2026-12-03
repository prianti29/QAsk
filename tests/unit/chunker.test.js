import { describe, it, expect } from 'vitest';
import { chunkText } from '../../src/chunker.js';

describe('chunkText', () => {
  it('keeps short text as one chunk', () => {
    expect(chunkText('Hello world.', 800, 150)).toEqual(['Hello world.']);
  });

  it('groups paragraphs until the chunk size is reached', () => {
    const paras = Array.from({ length: 6 }, (_, i) => `Paragraph ${i} `.repeat(20).trim());
    const chunks = chunkText(paras.join('\n\n'), 800, 150);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(800 + 150);
  });

  it('starts the next chunk with an overlap that begins on a whole word', () => {
    const a = 'alpha '.repeat(100).trim(); // 599 chars: fits in one chunk on its own
    const b = 'bravo '.repeat(20).trim();  // together they exceed 700, so b starts chunk 2
    const [, second] = chunkText(`${a}\n\n${b}`, 700, 100);
    expect(second.startsWith('alpha')).toBe(true);
    expect(second).toContain('bravo');
  });

  it('cuts one huge paragraph into overlapping fixed windows', () => {
    // windows of 800 that start every 800 - 150 = 650 chars: at 0, 650, 1300, 1950
    const text = Array.from({ length: 2000 }, (_, i) => String.fromCharCode(97 + (i % 26))).join('');
    const chunks = chunkText(text, 800, 150);
    expect(chunks.length).toBe(4);
    expect(chunks.every((c) => c.length <= 800)).toBe(true);
    expect(chunks[1].slice(0, 150)).toBe(chunks[0].slice(650)); // the 150-char overlap
  });
});
