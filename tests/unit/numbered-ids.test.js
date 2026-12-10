// Sheets numbered by section (1.1, 1.2, 3.5 …) use just the number as the ID.
// tests/fixtures/numbered-project: api.xlsx with AUTH and Orders sheets, and logout.csv (TC_LG_…).
import { describe, it, expect, beforeAll } from 'vitest';
import path from 'node:path';

let rag;
let withScope;

beforeAll(async () => {
  process.env.INDEX_FILE = path.resolve('tests/fixtures/numbered-project/index.json');
  rag = await import('../../src/rag.js');
  ({ withScope } = await import('../../src/vector-store.js'));
});

const ids = (rows) => rows.map((c) => c.id);

describe('numberedIds (IDs like "1.5")', () => {
  it('finds the row with that number in every sheet', async () => {
    const [found] = await rag.numberedIds('give me 1.5 test case');
    expect(found.number).toBe('1.5');
    expect(ids(found.rows)).toEqual(['api.xlsx › AUTH#1.5', 'api.xlsx › Orders#1.5']);
  });

  it('includes a repeated number ("3.5 (2)")', async () => {
    const [found] = await rag.numberedIds('test case 3.5');
    expect(ids(found.rows)).toEqual(['api.xlsx › Orders#3.5', 'api.xlsx › Orders#3.5 (2)']);
  });

  it('keeps to the chosen sheet, and says where else the number is', async () => {
    const [found] = await withScope(['api.xlsx › AUTH'], () => rag.numberedIds('1.5'));
    expect(ids(found.rows)).toEqual(['api.xlsx › AUTH#1.5']);
    expect(found.elsewhere).toEqual(['api.xlsx › Orders']);
  });

  it('ignores HTTP versions, version numbers and dotted versions', async () => {
    expect(await rag.numberedIds('which tests use HTTP 1.1?')).toEqual([]);
    expect(await rag.numberedIds('tested on version 1.2')).toEqual([]);
    expect(await rag.numberedIds('app 1.1.5 release')).toEqual([]);
  });
});

describe('a number the chosen file does not have', () => {
  const askIn = (files, question) => withScope(files, () => rag.ask(question));

  it('says it is not in the file, gives the file\'s IDs and where the number is', async () => {
    const { answer, sources } = await askIn(['logout.csv'], '1.5 test csae');
    expect(answer).toContain('**1.5 was not found** in logout.csv');
    expect(answer).toContain('IDs from TC_LG_001 to TC_LG_003');
    expect(answer).toContain('api.xlsx › AUTH, api.xlsx › Orders');
    expect(answer).toContain('"Ask about"');
    expect(sources).toEqual([]);
  });

  it('also for "give me 1.5 number test cases"', async () => {
    const { answer } = await askIn(['logout.csv'], 'Give me 1.5 number test cases');
    expect(answer).toContain('**1.5 was not found**');
  });

  it('says no document has a number that exists nowhere', async () => {
    const { answer } = await askIn([], 'show test case 9.9');
    expect(answer).toContain('**9.9 was not found** in your documents');
    expect(answer).toContain('No other document has a row with that number');
  });
});
