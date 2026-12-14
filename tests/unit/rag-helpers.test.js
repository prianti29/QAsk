// Tests for the code-side logic in rag.js: list mode, filters, exact counts, file
// picking and the ID check. Uses tests/fixtures/index.json (see vitest.config.js),
// never calls the AI and needs no API key.
import { describe, it, expect } from 'vitest';
import {
  REFERS_BACK, LIST_INTENT, ALL_SOURCES_INTENT, ALL_TEST_CASES, NOT_A_QUESTION, expandShortIds, normalizeIds, suggestIds, isLookupOnly, detectFilters, describeFilters,
  resultSummary, pickListSources, idCheck, isFilterOnly, notAQuestionReply, numberedIds, ask,
} from '../../src/rag.js';
import { chunksFromSource, withScope } from '../../src/vector-store.js';

const loginRows = () => chunksFromSource('opencart-login.csv');

// The fixture has no sheet numbered 1.1, 1.2 …: "1.5 test case" used to go to the AI, which
// answered "Please provide a clear question". Now code says the number isn't there.
describe('a number like "1.5" when no document numbers its rows that way', () => {
  const askIn = (files, question) => withScope(files, () => ask(question));

  it.each(['1.5 test case', '1.5 test csae', 'Give me 1.5 number test cases'])(
    'answers "%s" in code with the IDs the file does use', async (q) => {
      const { answer, sources, listOf } = await askIn(['opencart-logout.csv'], q);
      expect(answer).toContain('**1.5 was not found** in opencart-logout.csv');
      expect(answer).toMatch(/IDs from TC_LG_\d+ to TC_LG_\d+/);
      expect(answer).toContain('No other document has a row with that number');
      expect(sources).toEqual([]);
      expect(listOf).toBeNull();
    });

  it('says so for all documents too', async () => {
    const { answer } = await askIn([], 'test case 1.5');
    expect(answer).toContain('**1.5 was not found** in your documents');
  });

  it('marks the number as not an ID style of these documents', async () => {
    const [found] = await numberedIds('which tests wait 2.5 seconds before the timeout?');
    expect(found).toMatchObject({ number: '2.5', rows: [], elsewhere: [], anyNumbered: false });
  });
});

describe('LIST_INTENT (when to send every row)', () => {
  it.each([
    'give me login page test cases',
    'list all register tests',
    'how many tests passed',
    'which test cases failed',
    'which tests are not matched with the expected result',
    'show me high priority tests',
    'Give login test cases',
    'show register tests',
    'get logout test cases please',
  ])('matches "%s"', (q) => expect(LIST_INTENT.test(q)).toBe(true));

  it.each([
    'What is the expected session timeout?',
    'Who approved this test document?',
    'show the warning text for TC_LF_005',
    'What is the expected status code when accessing current seller with admin token?',
    'What is the expected result of TC_LF_001?',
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

describe('NOT_A_QUESTION (answered without search or an AI call)', () => {
  it.each(['Test', 'test', 'hi', 'Hello!', 'ok', 'thanks', '?', 'testing...'])(
    'matches "%s"', (q) => expect(NOT_A_QUESTION.test(q)).toBe(true));

  it.each(['test cases for login', 'which tests failed?', 'hi, which login tests failed?'])(
    'does not match a real question "%s"', (q) => expect(NOT_A_QUESTION.test(q)).toBe(false));
});

describe('notAQuestionReply', () => {
  it('greets and lists example questions as text', async () => {
    const reply = await notAQuestionReply();
    expect(reply).toMatch(/^Hi! I answer questions about your QA documents/);
    expect(reply).toMatch(/\n- \*.+\*/);
    expect(reply).not.toContain('[object Object]');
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

  it('maps "negative test cases" to Type = Negative', async () => {
    const rows = await loginRows();
    const filters = detectFilters('give me negative test cases', rows);
    expect(describeFilters(filters)).toBe('Type = Negative');
    const ids = rows.filter((r) => filters[0].values.has(r.text.match(/^Type: (.+)$/m)[1])).map((r) => r.id.split('#')[1]);
    expect(ids).toEqual(['TC_LF_002', 'TC_LF_004']);
  });

  it('combines type and priority', async () => {
    const filters = detectFilters('high priority positive tests', await loginRows());
    expect(describeFilters(filters)).toBe('Priority = High and Type = Positive');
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
    expect(summary).toContain('- Type Negative: 2 (TC_LF_002, TC_LF_004)');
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

  it('uses every test-case file for "give me negative test cases" (no sheet in the top results)', async () => {
    const top = [{ source: 'opencart-overview.md' }, { source: 'opencart-test-scenarios.csv' }];
    const cases = ['opencart-login.csv', 'opencart-logout.csv', 'opencart-register.csv'];
    expect((await pickListSources('give me negative test cases', top, 'give me negative test cases')).sort()).toEqual(cases);
    expect((await pickListSources('negative test cases', top)).sort()).toEqual(cases);
    expect(LIST_INTENT.test('negative test cases')).toBe(true);
  });

  it('a new kind-only question is not narrowed by a module the rewrite carried over', async () => {
    const own = 'give me negative test cases';
    const rewritten = 'Which negative logout test cases check the session?';
    expect((await pickListSources(`${own} ${rewritten}`, [], own)).sort())
      .toEqual(['opencart-login.csv', 'opencart-logout.csv', 'opencart-register.csv']);
  });

  it('a follow-up "only the negative ones" keeps the earlier module', async () => {
    const own = 'only the negative ones';
    const rewritten = 'Which login test cases are negative?';
    expect(await pickListSources(`${own} ${rewritten}`, [], own)).toEqual(['opencart-login.csv']);
  });

  it('keeps "negative login test cases" to the login file', async () => {
    expect(await pickListSources('show negative test cases for login', [])).toEqual(['opencart-login.csv']);
  });

  it('uses every test-case file when only a priority or result is given', async () => {
    const top = [{ source: 'opencart-register.csv' }, { source: 'opencart-register.csv' }];
    const sources = await pickListSources('give me medium priority test cases', top);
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
    expect(await pickListSources('give test cases for the account lockout', top)).toEqual(['opencart-login.csv']);
  });

  it("the user's own module beats a wrong ID the rewrite added", async () => {
    const own = 'Give me login test cases';
    const rewritten = 'What are the planned test cases and their priorities for the Login module (TS_001)?';
    expect(await pickListSources(`${own} ${rewritten}`, [], own)).toEqual(['opencart-login.csv']);
  });

  it('picks the file named in the question', async () => {
    expect(await pickListSources('which register test cases failed', [])).toEqual(['opencart-register.csv']);
  });

  it('uses the test cases OF a scenario for "test cases in TS_002", not the scenario list', async () => {
    expect(await pickListSources('What are all the positive test cases in TS_002 Login Functionality?', []))
      .toEqual(['opencart-login.csv']);
  });

  it('still uses the scenario list for "what is TS_002?"', async () => {
    expect(await pickListSources('what is TS_002?', [])).toEqual(['opencart-test-scenarios.csv']);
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

describe('expandShortIds ("tc 001" without the module part)', () => {
  const ids = async (q) => (await expandShortIds(q)).flatMap((s) => s.rows.map((c) => c.id.split('#')[1])).sort();

  it('finds the matching test case in EVERY sheet', async () => {
    expect(await ids('give me tc 001')).toEqual(['TC_LF_001', 'TC_LG_001', 'TC_RF_001']);
  });

  it.each(['TC-1', 'tc_001', 'test case 1', 'TC#001'])('understands "%s"', async (q) => {
    expect(await ids(q)).toEqual(['TC_LF_001', 'TC_LG_001', 'TC_RF_001']);
  });

  it('leaves scenario IDs alone ("TS_002" is a full ID, not a short test case ID)', async () => {
    expect(await expandShortIds('all the test cases for the login functionality (TS_002)')).toEqual([]);
    expect(await expandShortIds('what is ts 9')).toEqual([]);
  });

  it('returns no rows for a number nobody uses', async () => {
    const [s] = await expandShortIds('what is tc 099');
    expect(s.number).toBe('099');
    expect(s.rows).toEqual([]);
  });

  it('ignores full IDs and ordinary numbers', async () => {
    expect(await expandShortIds('give me TC_LF_001')).toEqual([]);
    expect(await expandShortIds('what happens after 5 failed login attempts?')).toEqual([]);
  });
});

describe('normalizeIds (IDs typed loosely)', () => {
  it.each([
    ['tc rg oo1', 'TC_RG_001'],
    ['give me tc lf 1', 'give me TC_LF_001'],
    ['TC-LG-003 details', 'TC_LG_003 details'],
    ['TC_LF_012', 'TC_LF_012'],
    ['what is ts 9', 'what is TS_009'],
    ['show scenario 12', 'show TS_012'],
    ['test cases for TS_002', 'test cases for TS_002'],
  ])('"%s" -> "%s"', async (input, output) => expect(await normalizeIds(input)).toBe(output));

  it('leaves ordinary text alone', async () => {
    expect(await normalizeIds('tc and 5 more')).toBe('tc and 5 more');
    expect(await normalizeIds('give me tc 001')).toBe('give me tc 001'); // no module code: handled by expandShortIds
  });
});

describe('suggestIds (closest real IDs for one that does not exist)', () => {
  const ids = async (id) => (await suggestIds(id)).map((c) => c.id.split('#')[1]);

  it('suggests the same number in other modules, Register first for "RG"', async () => {
    expect(await ids('TC_RG_001')).toEqual(['TC_RF_001', 'TC_LG_001', 'TC_LF_001']);
  });

  it('suggests the nearest numbers in the same module', async () => {
    expect((await ids('TC_LF_099'))[0]).toBe('TC_LF_004');
  });
});

describe('isLookupOnly (the message only asks for IDs)', () => {
  it.each(['TC_RG_001', 'give me TC_RG_001', 'show TC_LF_099 details please'])(
    'true for "%s"', async (q) => expect(await isLookupOnly(q)).toBe(true));
  it('false when something else is asked too', async () => {
    expect(await isLookupOnly('why did TC_RG_001 fail?')).toBe(false);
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

describe('REFERS_BACK (follow-ups that need the earlier conversation)', () => {
  it.each(['what about register?', 'register?', 'login only', 'and for logout', 'only the failed ones in login'])(
    'follow-up: "%s"', (q) => expect(REFERS_BACK.test(q)).toBe(true));

  it.each(['Give me login test cases', 'which register test cases failed?', 'show me the logout test cases with high priority'])(
    'complete question: "%s"', (q) => expect(REFERS_BACK.test(q)).toBe(false));
});

describe('isFilterOnly (a priority/result with no topic)', () => {
  it('is true for questions that only say which rows', () => {
    expect(isFilterOnly('give me medium priority test cases')).toBe(true);
    expect(isFilterOnly('Which test cases failed?')).toBe(true);
  });
  it('is false when a topic is named', () => {
    expect(isFilterOnly('high priority forgotten password test cases')).toBe(false);
    expect(isFilterOnly('medium priority login test cases')).toBe(false);
  });
});
