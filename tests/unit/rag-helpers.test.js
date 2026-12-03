// Tests for the code-side logic in rag.js: list mode, filters, exact counts, file
// picking and the ID check. Uses tests/fixtures/index.json (see vitest.config.js),
// never calls Claude and needs no API key.
import { describe, it, expect } from 'vitest';
import {
  LIST_INTENT, ALL_SOURCES_INTENT, ALL_TEST_CASES, detectFilters, describeFilters,
  resultSummary, pickListSources, idCheck,
} from '../../src/rag.js';
import { chunksFromSource } from '../../src/vector-store.js';

const loginRows = () => chunksFromSource('opencart-login.csv');

describe('LIST_INTENT (when to send every row)', () => {
  it.each([
    'give me login page test cases',
    'list all register tests',
    'how many tests passed',
    'which test cases failed',
    'which tests are not matched with the expected result',
    'show me high priority tests',
  ])('matches "%s"', (q) => expect(LIST_INTENT.test(q)).toBe(true));

  it.each([
    'What is the expected session timeout?',
    'Who approved this test document?',
  ])('does not match "%s"', (q) => expect(LIST_INTENT.test(q)).toBe(false));
});

describe('ALL_SOURCES_INTENT (questions about every sheet)', () => {
  it.each([
    'give me failed test cases from all the sheets',
    'failures across modules',
    'how many failed overall',
    'how many tests failed in total',
  ])('matches "%s"', (q) => expect(ALL_SOURCES_INTENT.test(q)).toBe(true));

  it('does not match a single-sheet question', () => {
    expect(ALL_SOURCES_INTENT.test('which login test cases failed')).toBe(false);
  });
});

describe('ALL_TEST_CASES ("all ... test cases", with up to two words between)', () => {
  it.each([
    'give all test cases',
    'give all positive test cases',
    'list all the negative tests',
    'show all high priority test cases',
  ])('matches "%s"', (q) => expect(ALL_TEST_CASES.test(q)).toBe(true));

  it('does not match questions without "all"', () => {
    expect(ALL_TEST_CASES.test('give positive test cases')).toBe(false);
  });
});

describe('detectFilters', () => {
  it('maps "failed" to Result = Fail', async () => {
    const filters = detectFilters('which test cases failed', await loginRows());
    expect(describeFilters(filters)).toBe('Result = Fail');
  });

  it('maps "not matched" to every result except Pass', async () => {
    const filters = detectFilters('which test cases are not matched', await loginRows());
    expect([...filters[0].values].sort()).toEqual(['Blocked', 'Fail']);
  });

  it('maps "not executed" to Blocked', async () => {
    const filters = detectFilters('which test cases were not executed', await loginRows());
    expect(describeFilters(filters)).toBe('Result = Blocked');
  });

  it('combines result and priority', async () => {
    const filters = detectFilters('which high priority test cases failed', await loginRows());
    expect(describeFilters(filters)).toBe('Result = Fail and Priority = High');
  });

  it('does not filter a behaviour question that only mentions failed attempts', async () => {
    expect(detectFilters('What happens after 5 failed login attempts?', await loginRows())).toEqual([]);
  });

  it('adds no filter when every value is asked for', async () => {
    expect(detectFilters('test cases that passed, failed or blocked', await loginRows())).toEqual([]);
  });

  it('uses scenario priorities like P0 when those are the values present', async () => {
    const rows = await chunksFromSource('opencart-test-scenarios.csv');
    expect(describeFilters(detectFilters('which scenarios have priority P0', rows))).toBe('Priority = P0');
  });
});

describe('resultSummary (exact counts done in code)', () => {
  it('counts results and result + priority for one file', async () => {
    const summary = resultSummary(await loginRows());
    expect(summary).toContain('- Result Fail: 2 (TC_LF_002, TC_LF_003)');
    expect(summary).toContain('- Result Fail + Priority High: 1 (TC_LF_002)');
    expect(summary).toContain('- Result Blocked: 1 (TC_LF_004)');
  });

  it('adds per-file counts when several files are listed', async () => {
    const rows = [...await loginRows(), ...await chunksFromSource('opencart-register.csv')];
    const summary = resultSummary(rows);
    expect(summary).toContain('- ALL FILES · Result Fail: 3');
    expect(summary).toContain('- opencart-login.csv · Result Fail: 2');
    expect(summary).toContain('- opencart-register.csv · Result Fail: 1');
  });

  it('returns nothing for rows without Result or Priority', () => {
    expect(resultSummary([{ id: 'x.md#1', source: 'x.md', text: 'just text' }])).toBe('');
  });
});

describe('pickListSources (which table files a list question is about)', () => {
  it('uses every file with a Result column for "all the sheets" result questions', async () => {
    const sources = await pickListSources('give me failed test cases from all the sheets', []);
    expect(sources.sort()).toEqual(['opencart-login.csv', 'opencart-logout.csv', 'opencart-register.csv']);
  });

  it('includes the scenario list for non-result "all" questions', async () => {
    const sources = await pickListSources('list everything across all the sheets', []);
    expect(sources).toContain('opencart-test-scenarios.csv');
  });

  it('uses every test-case file (not the scenario list) for "all positive test cases"', async () => {
    const sources = await pickListSources('give all positive test cases', []);
    expect(sources.sort()).toEqual(['opencart-login.csv', 'opencart-logout.csv', 'opencart-register.csv']);
  });

  it('keeps "all login test cases" to the login file', async () => {
    expect(await pickListSources('give all login test cases', [])).toEqual(['opencart-login.csv']);
  });

  it('does not vote for the scenario list when the question asks about test cases', async () => {
    const top = [
      { source: 'opencart-test-scenarios.csv' },
      { source: 'opencart-test-scenarios.csv' },
      { source: 'opencart-login.csv' },
    ];
    expect(await pickListSources('give positive test cases', top)).toEqual(['opencart-login.csv']);
  });

  it('picks the file named in the question', async () => {
    expect(await pickListSources('which register test cases failed', [])).toEqual(['opencart-register.csv']);
  });

  it('picks the file matching an ID prefix', async () => {
    expect(await pickListSources('give me TC_LG_005', [])).toEqual(['opencart-logout.csv']);
  });

  it('falls back to the table file most search results come from', async () => {
    const top = [
      { source: 'opencart-overview.md' },
      { source: 'opencart-register.csv' },
      { source: 'opencart-register.csv' },
      { source: 'opencart-login.csv' },
    ];
    expect(await pickListSources('which tests check the confirmation email', top)).toEqual(['opencart-register.csv']);
  });
});

describe('idCheck (test case IDs checked in code)', () => {
  it('confirms an ID that exists and names its file', async () => {
    expect(await idCheck('What is TC_LF_002?')).toContain('TC_LF_002: exists in opencart-login.csv');
  });

  it('says a missing ID does not exist and gives the real range', async () => {
    const out = await idCheck('Give me TC_LF_099');
    expect(out).toContain('TC_LF_099: does NOT exist');
    expect(out).toContain('from TC_LF_001 to TC_LF_004 (4 in total)');
  });

  it('handles an unknown prefix', async () => {
    expect(await idCheck('Give me TC_XX_001')).toContain('no IDs start with TC_XX_');
  });

  it('returns nothing when the question has no IDs', async () => {
    expect(await idCheck('which tests failed')).toBe('');
  });
});
