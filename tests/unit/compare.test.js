// Comparing two test runs: rows matched by ID, results compared in code.
// The "later run" is the fixture's login sheet with a few results changed.
import { describe, it, expect } from 'vitest';
import { compareRows, compareMarkdown, compareSources, outcome, CompareError } from '../../src/compare.js';
import { chunksFromSource } from '../../src/vector-store.js';

const LOGIN = 'opencart-login.csv';
const LATER = 'opencart-login-run2.csv';

// A copy of the login sheet as another file, with some Result values changed and rows added/removed
async function laterRun(changes = {}, { drop = [], add = [] } = {}) {
  const rows = (await chunksFromSource(LOGIN)).filter((r) => !drop.includes(r.id.split('#')[1]));
  const copy = rows.map((r) => {
    const id = r.id.split('#')[1];
    let text = r.text.replace(`[${LOGIN}]`, `[${LATER}]`);
    if (changes[id]) text = text.replace(/^Result: .*$/m, `Result: ${changes[id]}`);
    return { ...r, id: `${LATER}#${id}`, source: LATER, file: LATER, text };
  });
  return [...copy, ...add.map((id) => ({ ...rows[0], id: `${LATER}#${id}`, source: LATER, file: LATER,
    text: rows[0].text.replace(/^(Test Case ID|ID)?[^:\n]*: .*$/m, (line) => line.replace(/: .*/, `: ${id}`)).replace(`[${LOGIN}]`, `[${LATER}]`) }))];
}

describe('outcome', () => {
  it.each([['Fail', 'fail'], ['Failed', 'fail'], ['Pass', 'pass'], ['Passed', 'pass'], ['OK', 'pass'],
    ['Blocked', 'other'], ['Not Run', 'other'], ['', 'other']])('"%s" is %s', (v, o) => expect(outcome(v)).toBe(o));
});

describe('compareRows', () => {
  it('finds newly failed, fixed and still failing test cases', async () => {
    const before = await chunksFromSource(LOGIN);
    const resultOf = (id) => before.find((r) => r.id.endsWith(`#${id}`)).text.match(/^Result: (.*)$/m)[1];
    const failing = before.filter((r) => /^Result: Fail/m.test(r.text)).map((r) => r.id.split('#')[1]);
    const passing = before.filter((r) => /^Result: Pass/m.test(r.text)).map((r) => r.id.split('#')[1]);
    expect(failing.length).toBeGreaterThan(1);
    const [fixedId, ...stillIds] = failing;
    const c = compareRows(LOGIN, before, LATER, await laterRun({ [fixedId]: 'Pass', [passing[0]]: 'Fail' }));

    expect(c.resultColumn).toBe('Result');
    expect(c.newlyFailed.map((r) => r.id)).toEqual([passing[0]]);
    expect(c.newlyFailed[0]).toMatchObject({ before: resultOf(passing[0]), after: 'Fail' });
    expect(c.newlyFailed[0].title).toBeTruthy();
    expect(c.fixed.map((r) => r.id)).toEqual([fixedId]);
    expect(c.stillFailing.map((r) => r.id)).toEqual(stillIds);
    expect(c.matched).toBe(before.length);
    expect(c.unchanged).toBe(before.length - 2 - stillIds.length - c.changed.length);
  });

  it('lists test cases only in one run', async () => {
    const before = await chunksFromSource(LOGIN);
    const gone = before[1].id.split('#')[1];
    const c = compareRows(LOGIN, before, LATER, await laterRun({}, { drop: [gone], add: ['TC_LF_999'] }));
    expect(c.removed.map((r) => r.id)).toEqual([gone]);
    expect(c.added.map((r) => r.id)).toEqual(['TC_LF_999']);
    expect(c.newlyFailed).toEqual([]);
  });

  it('refuses the same sheet twice and sheets without a result column', async () => {
    const rows = await chunksFromSource(LOGIN);
    expect(() => compareRows(LOGIN, rows, LOGIN, rows)).toThrow(CompareError);
    const overview = await chunksFromSource('opencart-overview.md');
    expect(() => compareRows(LOGIN, rows, 'opencart-overview.md', overview)).toThrow(/can't be compared|no result/);
  });
});

describe('compareMarkdown', () => {
  it('writes a summary and one table per kind of change', async () => {
    const before = await chunksFromSource(LOGIN);
    const passing = before.find((r) => /^Result: Pass/m.test(r.text)).id.split('#')[1];
    const md = compareMarkdown(compareRows(LOGIN, before, LATER, await laterRun({ [passing]: 'Fail' })));
    expect(md).toContain(`**Comparing ${LOGIN} (earlier run) with ${LATER} (later run)**`);
    expect(md).toContain('**1 newly failed**');
    expect(md).toMatch(/### Newly failed \(1\)\n\n\| ID \| Title \| Result before \| Result after \|/);
    expect(md).toContain(`| ${passing} |`);
  });

  it('says when nothing changed', async () => {
    const before = await chunksFromSource(LOGIN);
    const md = compareMarkdown(compareRows(LOGIN, before, LATER, await laterRun()));
    expect(md).toContain('Nothing changed');
    expect(md).toContain('**0 newly failed**');
  });

  it('only warns when no IDs match, instead of listing every row', async () => {
    const md = compareMarkdown(compareRows(LOGIN, await chunksFromSource(LOGIN), 'opencart-logout.csv', await chunksFromSource('opencart-logout.csv')));
    expect(md).toContain('No test case IDs match');
    expect(md).not.toContain('###');
  });

  it('escapes table pipes and line breaks in cells', () => {
    const md = compareMarkdown({ before: 'a', after: 'b', resultColumn: 'Status', matched: 1, unchanged: 0,
      newlyFailed: [{ id: 'X-1', title: 'a | b\nc', before: 'Pass', after: 'Fail' }], fixed: [], stillFailing: [], changed: [], added: [], removed: [] });
    expect(md).toContain('| X-1 | a \\| b<br>c | Pass | Fail |');
  });
});

describe('compareSources', () => {
  it('refuses a sheet that is not indexed', async () => {
    await expect(compareSources(LOGIN, 'nope.csv')).rejects.toThrow(/not in your documents/);
  });
});
