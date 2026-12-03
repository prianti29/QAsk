import { describe, it, expect } from 'vitest';
import { tokenize, BM25 } from '../../src/keyword-search.js';

describe('tokenize', () => {
  it('lowercases, removes stopwords and punctuation', () => {
    expect(tokenize('Which scenarios have priority P0?')).toEqual(['scenario', 'priority', 'p0']);
  });

  it('matches plurals to singulars, but leaves pass/status alone', () => {
    expect(tokenize('payments payment pass status')).toEqual(['payment', 'payment', 'pass', 'status']);
  });

  it('keeps test case IDs as one token', () => {
    expect(tokenize('Give me TC_LF_003')).toContain('tc_lf_003');
  });

  it('drops single letters but keeps single digits', () => {
    expect(tokenize('a b 5')).toEqual(['5']);
  });
});

describe('BM25', () => {
  const docs = [
    'Scenario TS_001 Priority: P0 register',
    'Scenario TS_005 Priority: P1 search',
    'Scenario TS_009 Priority: P4 wish list',
    'Login test case TC_LF_003 invalid email',
  ];
  const bm25 = new BM25(docs);

  it('gives 0 to chunks that share no words with the query', () => {
    expect(bm25.score('checkout payment')).toEqual([0, 0, 0, 0]);
  });

  it('ranks the chunk with the rare word highest', () => {
    const scores = bm25.score('which scenario has priority P0');
    expect(scores.indexOf(Math.max(...scores))).toBe(0);
  });

  it('weights rare words more than common ones', () => {
    const [rare] = new BM25(docs).score('p0');
    const [common] = new BM25(docs).score('scenario');
    expect(rare).toBeGreaterThan(common);
  });

  it('finds an exact test case ID', () => {
    const scores = bm25.score('TC_LF_003');
    expect(scores[3]).toBeGreaterThan(0);
    expect(scores.slice(0, 3)).toEqual([0, 0, 0]);
  });
});
