// Compare two test runs: the same test cases in two sheets (an earlier and a later run, e.g.
// login-run-1.csv and login-run-2.csv, or two tabs of one workbook). Rows are matched by ID
// and their result/status column (found by layout.js) is compared, all in code: no AI call,
// so the counts are exact. The answer is Markdown, shown in the chat like any other answer.
import { describeTables } from './layout.js';
import { chunksFromSource, listSources, withScope } from './vector-store.js';
import { keyOf } from './rows.js';

export class CompareError extends Error {}

const FAIL = /\b(fail(ed|ing|s)?|broken|error|bug|defect|ko)\b/i;
const PASS = /\b(pass(ed|es)?|ok|success(ful)?|done|green)\b/i;
// "pass", "fail" or "other" (blocked, skipped, not run, empty …)
export const outcome = (value) => (!value ? 'other' : FAIL.test(value) ? 'fail' : PASS.test(value) ? 'pass' : 'other');

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, '<br>').trim() || '—';

// Pure, for tests: two lists of rows (chunks) -> the comparison
export function compareRows(beforeSource, beforeRows, afterSource, afterRows) {
  if (beforeSource === afterSource) throw new CompareError('Choose two different sheets to compare.');
  const layout = describeTables(new Map([[beforeSource, beforeRows], [afterSource, afterRows]]));
  for (const source of [beforeSource, afterSource]) {
    const t = layout.table(source);
    if (!t) throw new CompareError(`"${source}" is not a sheet with one test case per row, so it can't be compared.`);
    if (!t.role.result) throw new CompareError(`"${source}" has no result or status column (such as "Result" or "Status"), so there is nothing to compare.`);
  }
  const index = (rows) => new Map(rows.map((r) => [keyOf(r), r]));
  const before = index(beforeRows);
  const after = index(afterRows);
  const title = (r) => layout.value(r, 'title') || '';
  const result = (r) => layout.value(r, 'result') || '';

  const groups = { newlyFailed: [], fixed: [], stillFailing: [], changed: [], added: [], removed: [] };
  let unchanged = 0;
  for (const [id, a] of after) {
    const b = before.get(id);
    const row = { id, title: title(a) || (b && title(b)), before: b ? result(b) : '', after: result(a) };
    if (!b) { groups.added.push(row); continue; }
    const [was, now] = [outcome(row.before), outcome(row.after)];
    if (now === 'fail' && was !== 'fail') groups.newlyFailed.push(row);
    else if (was === 'fail' && now === 'pass') groups.fixed.push(row);
    else if (was === 'fail' && now === 'fail') groups.stillFailing.push(row);
    else if (row.before.trim().toLowerCase() !== row.after.trim().toLowerCase()) groups.changed.push(row);
    else unchanged++;
  }
  for (const [id, b] of before) {
    if (!after.has(id)) groups.removed.push({ id, title: title(b), before: result(b), after: '' });
  }
  const matched = [...after.keys()].filter((id) => before.has(id)).length;
  return {
    before: beforeSource,
    after: afterSource,
    resultColumn: layout.label('result'),
    matched,
    unchanged,
    ...groups,
  };
}

// The comparison as Markdown: a summary line, then one table per kind of change
export function compareMarkdown(c) {
  const out = [
    `**Comparing ${c.before} (earlier run) with ${c.after} (later run)**, by the ${c.resultColumn} column.`,
    '',
    `- ${c.matched} test cases are in both runs; ${c.unchanged} have the same ${c.resultColumn}.`,
    `- **${c.newlyFailed.length} newly failed**, ${c.fixed.length} fixed, ${c.stillFailing.length} still failing, ${c.changed.length} other changes.`,
  ];
  if (c.added.length || c.removed.length) out.push(`- ${c.added.length} only in the later run, ${c.removed.length} only in the earlier run.`);
  // No shared IDs: listing every row of both sheets as "only in one run" would just be noise
  if (!c.matched) {
    out.push('', 'No test case IDs match between the two sheets. Check that they are runs of the same test cases.');
    return out.join('\n');
  }

  const section = (heading, rows, columns = ['before', 'after']) => {
    if (!rows.length) return;
    const names = { before: `${c.resultColumn} before`, after: `${c.resultColumn} after` };
    out.push('', `### ${heading} (${rows.length})`, '',
      `| ID | Title | ${columns.map((k) => names[k]).join(' | ')} |`,
      `|---|---|${columns.map(() => '---').join('|')}|`,
      ...rows.map((r) => `| ${cell(r.id)} | ${cell(r.title)} | ${columns.map((k) => cell(r[k])).join(' | ')} |`));
  };
  section('Newly failed', c.newlyFailed);
  section('Fixed', c.fixed);
  section('Still failing', c.stillFailing);
  section(`Other ${c.resultColumn} changes`, c.changed);
  section('Only in the later run', c.added, ['after']);
  section('Only in the earlier run', c.removed, ['before']);
  if (!c.newlyFailed.length && !c.fixed.length && !c.changed.length && c.matched) {
    out.push('', `Nothing changed: every test case in both runs has the same ${c.resultColumn}.`);
  }
  return out.join('\n');
}

// Two indexed sheets, by name (e.g. "plan.xlsx › Login"), from all documents
export async function compareSources(beforeSource, afterSource) {
  return withScope([], async () => {
    const known = new Set(await listSources());
    for (const s of [beforeSource, afterSource]) {
      if (typeof s !== 'string' || !known.has(s)) throw new CompareError(`"${s}" is not in your documents.`);
    }
    const comparison = compareRows(beforeSource, await chunksFromSource(beforeSource), afterSource, await chunksFromSource(afterSource));
    return { ...comparison, markdown: compareMarkdown(comparison) };
  });
}
