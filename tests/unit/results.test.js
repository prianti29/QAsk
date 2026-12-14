// What a result cell means, and that list questions, exact counts and run comparison agree on it.
import { describe, it, expect } from 'vitest';
import { outcome, resultText } from '../../src/results.js';
import { detectFilters, describeFilters, resultSummary } from '../../src/rag.js';
import { compareRows } from '../../src/compare.js';

describe('outcome', () => {
  it.each([
    ['Pass', 'pass'], ['Passed', 'pass'], ['OK', 'pass'], ['Successful', 'pass'], ['Done', 'pass'],
    ['Fail', 'fail'], ['Failed', 'fail'], ['KO', 'fail'], ['NOK', 'fail'], ['Error', 'fail'],
    ['Blocked', 'blocked'], ['Skipped', 'blocked'], ['Not Run', 'blocked'], ['N/A', 'blocked'],
    ['', 'other'], [undefined, 'other'], ['See notes', 'other'],
  ])('"%s" is %s', (value, kind) => expect(outcome(value)).toBe(kind));

  it.each([
    ['Not OK', 'fail'], ['Not passed', 'fail'], ['Did not pass', 'fail'], ["Didn't pass", 'fail'], ['Unsuccessful', 'fail'],
    ['No error', 'pass'], ['No errors', 'pass'], ['Did not fail', 'pass'], ['0 bugs', 'pass'],
    ['Not done', 'blocked'], ['Not executed', 'blocked'], ['Not yet passed', 'blocked'],
  ])('reads the negation in "%s": %s', (value, kind) => expect(outcome(value)).toBe(kind));

  it.each([
    ['Pass - no errors', 'pass'], ['Passed (bug 12 is closed)', 'pass'], ['Failed (blocked by login)', 'fail'],
    ['Fail, not passed', 'fail'], ['Fail\n#Issue No: 1.1', 'fail'], ['Pass\nFailed last week', 'pass'],
  ])('goes by the status named first in "%s": %s', (value, kind) => expect(outcome(value)).toBe(kind));

  it.each(['Pass/Fail', 'Pass or Fail', 'Partially passed'])('does not guess for "%s"', (v) => expect(outcome(v)).toBe('other'));
});

describe('a result with a note under it', () => {
  const SOURCE = 'api.csv';
  const row = (id, result, source = SOURCE) => ({
    id: `${source}#${id}`, source, table: true, text: `[${source}]\nID: ${id}\nTitle: Check the endpoint ${id}\nResult: ${result}`,
  });
  const rows = [row('A-1', 'Pass'), row('A-2', 'Fail'), row('A-3', 'Fail\n#Issue No: 1.1'), row('A-4', 'Pass')];

  it('keeps only the status as its text', () => expect(resultText('Fail\n#Issue No: 1.1')).toBe('Fail'));

  it('is found by "which test cases failed?"', () => {
    const filters = detectFilters('which test cases failed?', rows);
    expect([...filters[0].values]).toEqual(['Fail', 'Fail\n#Issue No: 1.1']);
    expect(describeFilters(filters)).toBe('Result = Fail');
  });

  it('is counted with the other failures', () => {
    expect(resultSummary(rows)).toContain('- Result Fail: 2 (A-2, A-3)');
  });

  it('is "still failing" when comparing runs', () => {
    const later = [row('A-1', 'Not OK', 'b.csv'), row('A-2', 'Fail', 'b.csv'), row('A-3', 'Fail', 'b.csv'), row('A-4', 'Pass', 'b.csv')];
    const c = compareRows(SOURCE, rows, 'b.csv', later);
    expect(c.newlyFailed.map((r) => r.id)).toEqual(['A-1']);
    expect(c.stillFailing.map((r) => r.id)).toEqual(['A-2', 'A-3']);
    expect(c.fixed).toEqual([]);
  });
});
