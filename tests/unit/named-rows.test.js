// "Why did TC_LF_001 fail?" when it passed: the result filter keeps only the failed rows, but
// the AI must still see the row the question names, marked as not matching.
// In the fixture index, TC_LF_002 and TC_LF_003 failed and TC_LF_001 passed.
import { describe, it, expect, vi } from 'vitest';
import { retrieve } from '../../src/list-mode.js';
import { buildPrompt } from '../../src/prompt.js';

// Keyword search only, so the test doesn't download the embedding model
vi.mock('../../src/embeddings.js', () => ({
  embed: async (texts) => texts.map(() => []),
  cosineSimilarity: () => 0,
}));

const loginIds = (chunks) => chunks.filter((c) => c.source === 'opencart-login.csv').map((c) => c.id.split('#')[1]).sort();
const ask = (question, own = question) => retrieve(question, true, `${own} ${question}`, own);

describe('a test case named in a filtered question', () => {
  it('is sent even when it does not match the filter', async () => {
    const { chunks, listOf } = await ask('Why did TC_LF_001 fail?');
    expect(listOf.filters).toBe('Result = Fail');
    expect(loginIds(chunks)).toEqual(['TC_LF_001', 'TC_LF_002', 'TC_LF_003']);
  });

  it('is not counted as a match', async () => {
    const { listOf } = await ask('Why did TC_LF_001 fail?');
    expect(listOf).toMatchObject({ matched: 2, sent: 2, named: ['TC_LF_001'] });
  });

  it('is found when only the rewritten follow-up names it', async () => {
    const { listOf } = await ask('Why did TC_LF_001 fail?', 'why did it fail?');
    expect(listOf.named).toEqual(['TC_LF_001']);
  });

  it('is sent once when it does match', async () => {
    const { chunks, listOf } = await ask('Why did TC_LF_002 fail?');
    expect(loginIds(chunks)).toEqual(['TC_LF_002', 'TC_LF_003']);
    expect(listOf.named).toEqual([]);
  });

  it('changes nothing for a question that names no test case', async () => {
    const { chunks, listOf } = await ask('Which login test cases failed?');
    expect(loginIds(chunks)).toEqual(['TC_LF_002', 'TC_LF_003']);
    expect(listOf.named).toEqual([]);
  });
});

describe('what the AI is told about it', () => {
  const note = (prompt) => prompt.match(/<documents note="([^"]*)">/)[1];

  it('says the row does not match, next to the complete set', async () => {
    const { chunks, listOf, summaryRows } = await ask('Why did TC_LF_001 fail?');
    const text = note(buildPrompt('Why did TC_LF_001 fail?', chunks, listOf, summaryRows));
    expect(text).toContain('ALL 2 rows of opencart-login.csv with Result = Fail');
    expect(text).toContain('TC_LF_001, which the question names, does NOT match this filter');
  });

  it('says nothing about named rows when there are none', async () => {
    const { chunks, listOf, summaryRows } = await ask('Which login test cases failed?');
    expect(note(buildPrompt('Which login test cases failed?', chunks, listOf, summaryRows))).not.toContain('the question names');
  });
});
