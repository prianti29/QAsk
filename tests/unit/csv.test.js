import { describe, it, expect } from 'vitest';
import { parseCsv, csvToRecords } from '../../src/loaders.js';

describe('parseCsv', () => {
  it('splits simple rows and cells', () => {
    expect(parseCsv('a,b,c\n1,2,3')).toEqual([['a', 'b', 'c'], ['1', '2', '3']]);
  });

  it('keeps commas and line breaks inside quoted cells', () => {
    const csv = 'ID,Steps\nTC_1,"1. Open, then click\n2. Submit"';
    expect(parseCsv(csv)).toEqual([['ID', 'Steps'], ['TC_1', '1. Open, then click\n2. Submit']]);
  });

  it('turns "" inside a quoted cell into one quote', () => {
    expect(parseCsv('A\n"Validate ""Thank you"" email"')[1]).toEqual(['Validate "Thank you" email']);
  });

  it('handles Windows line endings (CRLF)', () => {
    expect(parseCsv('a,b\r\n1,2\r\n')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('drops the byte-order mark Excel adds at the start', () => {
    expect(parseCsv('﻿Test Case ID,Title\nTC_1,x')[0][0]).toBe('Test Case ID');
  });

  it('keeps empty cells in place', () => {
    expect(parseCsv('a,,c')).toEqual([['a', '', 'c']]);
  });
});

describe('csvToRecords', () => {
  const csv = 'Test Case ID,Title,Priority,Result\nTC_LF_001,Valid login,High,Pass\nTC_LF_002,Invalid login,,Fail';

  it('makes one record per row, keyed by the first column', () => {
    const records = csvToRecords(csv);
    expect(records.map((r) => r.key)).toEqual(['TC_LF_001', 'TC_LF_002']);
  });

  it('writes each cell as "Column: value" so headers travel with the data', () => {
    expect(csvToRecords(csv)[0].text).toBe('Test Case ID: TC_LF_001\nTitle: Valid login\nPriority: High\nResult: Pass');
  });

  it('skips empty cells', () => {
    expect(csvToRecords(csv)[1].text).not.toContain('Priority');
  });

  it('ignores blank lines and returns nothing for a header-only file', () => {
    expect(csvToRecords('ID,Title\n\n')).toEqual([]);
  });
});
