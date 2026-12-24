// The arithmetic of the retrieval eval (npm run eval:retrieval)
import { describe, it, expect } from 'vitest';
import { expandIds, mean, missing, recall, reciprocalRank } from '../../src/retrieval-metrics.js';

describe('expandIds', () => {
  it('writes out a range and keeps the leading zeros', () => {
    expect(expandIds(['login.csv#TC_LF_008..TC_LF_011']))
      .toEqual(['login.csv#TC_LF_008', 'login.csv#TC_LF_009', 'login.csv#TC_LF_010', 'login.csv#TC_LF_011']);
  });

  it('leaves single IDs alone, numbered ones included', () => {
    const single = ['overview.md#1', 'api.xlsx › Orders#3.5 (2)', 'login.csv#TC_LF_012'];
    expect(expandIds(single)).toEqual(single);
  });

  it('does not expand a range across two ID styles, so the index check reports it', () => {
    expect(expandIds(['login.csv#TC_LF_001..TC_RF_003'])).toEqual(['login.csv#TC_LF_001..TC_RF_003']);
  });

  it('rejects a backwards range, which would expect nothing and always pass', () => {
    expect(() => expandIds(['login.csv#TC_LF_004..TC_LF_002'])).toThrow('backwards');
  });
});

describe('recall and missing', () => {
  it('is the share of expected chunks that were found, in any order', () => {
    expect(recall(['a', 'b'], ['b', 'x', 'a'])).toBe(1);
    expect(recall(['a', 'b', 'c', 'd'], ['x', 'd'])).toBe(0.25);
    expect(recall(['a'], [])).toBe(0);
  });

  it('names the chunks that were not found', () => {
    expect(missing(['a', 'b', 'c'], ['b'])).toEqual(['a', 'c']);
  });
});

describe('reciprocalRank', () => {
  it('is 1 / the position of the first expected chunk', () => {
    expect(reciprocalRank(['a'], ['a', 'x'])).toBe(1);
    expect(reciprocalRank(['a', 'b'], ['x', 'b', 'a'])).toBe(0.5);
  });

  it('is 0 when no expected chunk came back', () => {
    expect(reciprocalRank(['a'], ['x', 'y'])).toBe(0);
  });

  it('gives the MRR when averaged', () => {
    expect(mean([1, 0.5, 0])).toBe(0.5);
  });
});
