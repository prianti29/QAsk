// What a result/status cell means, whatever words a sheet uses. Used by list questions
// ("which tests failed?"), exact counts and run comparison, so all three agree.

// "Fail\n#Issue No: 1.1" -> "Fail": the result is the first line, the rest is a note
export const resultText = (value) => String(value ?? '').trim().split('\n')[0].trim();

const PASS = '(?:pass(?:ed|es|ing)?|ok|okay|success(?:ful(?:ly)?)?|green)';
const FAIL = '(?:fail(?:ed|ing|s|ures?)?|errors?|bugs?|defects?|issues?|broken)';
const NOT = "(?:not|no|never|without|zero|0|cannot|\\w+n['’]t)\\s+(?:(?:any|been|fully|a)\\s+)?";

// Each pattern includes its negation, so "Not OK" starts as a fail before "OK" is seen as a pass
const KINDS = [
  ['blocked', /\b(?:blocked|skipped|pending|untested|n\/a|not\s+yet|not\s+(?:been\s+)?(?:run|executed|tested|started|done|completed?|applicable))\b|^na$/i],
  ['fail', new RegExp(`\\b(?:${NOT}${PASS}|fail(?:ed|ing|s|ures?)?|errors?|bugs?|defects?|broken|unsuccessful(?:ly)?|nok|ko)\\b`, 'i')],
  ['pass', new RegExp(`\\b(?:${NOT}${FAIL}|${PASS}|done)\\b`, 'i')],
];
// Neither one: an unfilled "Pass/Fail" template cell, or "Partially passed"
const UNCLEAR = /\bpass(?:ed)?\s*(?:\/|\bor\b)\s*fail|\bpartial(?:ly)?\b/i;

// "pass", "fail", "blocked" (also not run, skipped, N/A) or "other" (empty or unknown).
// The status named first decides: "Failed (blocked by login)" is a fail.
export function outcome(value) {
  const text = resultText(value);
  if (!text || UNCLEAR.test(text)) return 'other';
  let best = null;
  for (const [kind, re] of KINDS) {
    const at = text.search(re);
    if (at >= 0 && (!best || at < best.at)) best = { kind, at };
  }
  return best?.kind ?? 'other';
}
