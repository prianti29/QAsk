// API test sheets hold JSON inside cells. Its lines ("type": "error") must not be read as columns.
import { describe, it, expect } from 'vitest';
import { describeTables } from '../../src/layout.js';

const SOURCE = 'pet-api.csv';
const row = (id, title, received, result) => ({
  id: `${SOURCE}#${id}`,
  source: SOURCE,
  table: true,
  text: [
    `[${SOURCE}]`, `ID: ${id}`, 'Module: Pet', `Test Case: ${title}`,
    'Test Data: {\n    "name": "Rex",\n    "status": "sold"\n}',
    'URL: see\nhttps://example.com/pet',
    `Received Content: {\n    "code": 1,\n    "type": "${received}",\n"message": "unindented"\n}`,
    `Test Result: ${result}`,
  ].join('\n'),
});
const rows = [
  row('1.1', 'Create a pet with every field', 'ok', 'Pass'),
  row('1.2', 'Create a pet without a name', 'error', 'Fail'),
  row('1.3', 'Get a pet by its ID', 'ok', 'Pass'),
];
const layout = describeTables(new Map([[SOURCE, rows]]));
const table = layout.table(SOURCE);

describe('sheets with JSON in their cells', () => {
  it('lists only the real columns', () => {
    expect(table.columns).toEqual(['ID', 'Module', 'Test Case', 'Test Data', 'URL', 'Received Content', 'Test Result']);
  });

  it('takes the title from its column, and finds no type or priority in the JSON', () => {
    expect(table.role).toEqual({ result: 'Test Result', priority: null, type: null, title: 'Test Case' });
    expect(layout.value(rows[1], 'title')).toBe('Create a pet without a name');
  });

  it('keeps the whole JSON in its cell', () => {
    expect(table.fields.get(rows[1].id).get('Received Content'))
      .toBe('{\n    "code": 1,\n    "type": "error",\n"message": "unindented"\n}');
    expect(table.fields.get(rows[0].id).get('URL')).toBe('see\nhttps://example.com/pet');
  });
});
