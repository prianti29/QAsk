// The same code on a differently shaped project (tests/fixtures/other-project): columns
// ID / Summary / Requirement / Status / Severity / Category, IDs like CHK-01 and CART-03,
// and a requirements sheet the test cases link to. Nothing here is OpenCart-specific.
import { describe, it, expect, beforeAll } from 'vitest';
import path from 'node:path';

let rag;
let layout;
const CASES = ['shop-cart.csv', 'shop-checkout.csv'];

beforeAll(async () => {
  process.env.INDEX_FILE = path.resolve('tests/fixtures/other-project/index.json');
  rag = await import('../../src/rag.js');
  layout = await (await import('../../src/layout.js')).getLayout();
});

const rowsOf = (source) => layout.table(source).rows;
const ids = (rows) => rows.map((c) => c.id.split('#')[1]);

describe('layout learned from the data', () => {
  it('finds the column roles by name', () => {
    expect(layout.table('shop-checkout.csv').role).toEqual({ result: 'Status', priority: 'Severity', type: 'Category', title: 'Summary' });
  });

  it('treats the linked requirements sheet as a list, not test cases', () => {
    expect(layout.caseTables.sort()).toEqual(CASES);
    expect(layout.table('shop-checkout.csv').link).toEqual({ column: 'Requirement', target: 'shop-requirements.csv' });
  });
});

describe('filters use the sheet\'s own column names and values', () => {
  const rows = () => [...rowsOf('shop-checkout.csv'), ...rowsOf('shop-cart.csv')];
  const filter = (q) => rag.describeFilters(rag.detectFilters(q, rows()));

  it('maps "failed" to Status = Failed', () => expect(filter('which test cases failed')).toBe('Status = Failed'));
  it('maps "not executed" to Not Run', () => expect(filter('which test cases were not executed')).toBe('Status = Not Run'));
  it('filters by Severity', () => expect(filter('give me critical test cases')).toBe('Severity = Critical'));
  it('filters by Category', () => expect(filter('negative test cases')).toBe('Category = Negative'));
  it('"not matched" means everything but Passed', () => {
    expect(filter('which tests did not match')).toBe('Status = Failed or Not Run');
  });
});

describe('which sheets a list question uses', () => {
  const top = [{ source: 'shop-requirements.csv' }];
  it('negative test cases -> every test case sheet', async () => {
    expect((await rag.pickListSources('give me negative test cases', top, 'give me negative test cases')).sort()).toEqual(CASES);
  });
  it('a named module -> that sheet', async () => {
    expect(await rag.pickListSources('failed cart test cases', top, 'failed cart test cases')).toEqual(['shop-cart.csv']);
  });
  it('test cases for a requirement -> the sheets linked to it', async () => {
    expect(await rag.pickListSources('list the test cases for REQ-2', top)).toEqual(['shop-checkout.csv']);
  });
});

describe('IDs in this project\'s style', () => {
  it('fixes loosely typed IDs', async () => {
    expect(await rag.normalizeIds('what does chk 3 check')).toBe('what does CHK-03 check');
    expect(await rag.normalizeIds('show cart-2')).toBe('show CART-02');
    expect(await rag.normalizeIds('req 4')).toBe('REQ-4');
  });

  it('leaves words alone that only look like a family', async () => {
    expect(await rag.normalizeIds('add 2 items to the cart 3 times')).toBe('add 2 items to the cart 3 times');
  });

  it('says an ID does not exist, with its range and the closest IDs', async () => {
    const check = await rag.idCheck('CHK-99');
    expect(check).toContain('CHK-99: does NOT exist');
    expect(check).toContain('run from CHK-01 to CHK-06');
    const reply = await rag.notFoundReply(['CHK-99']);
    expect(reply.text).toContain('**CHK-99 was not found**');
    expect(ids(reply.sources)[0]).toBe('CHK-06');
  });

  it('knows a lookup-only message', async () => {
    expect(await rag.isLookupOnly('show CHK-99 details')).toBe(true);
    expect(await rag.isLookupOnly('why did CHK-02 fail?')).toBe(false);
  });
});

describe('exact counts', () => {
  it('counts by Status and Severity', () => {
    const summary = rag.resultSummary(rowsOf('shop-checkout.csv'));
    expect(summary).toContain('- Status Failed: 2 (CHK-02, CHK-04)');
    expect(summary).toContain('- Severity Critical: 2 (CHK-01, CHK-02)');
    expect(summary).toContain('- Status Failed + Severity Critical: 1 (CHK-02)');
  });
});
