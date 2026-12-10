// What a question asks for, read from its words (no AI call): every sheet, a list of rows,
// a follow-up that points back, or not a question at all. Used by rag.js and list-mode.js.

// "from all the sheets", "across modules", "overall", "in total" -> every sheet
const ALL_SOURCES_INTENT = new RegExp('\\b(' + [
  '(all|every|each|both)\\s+(of\\s+)?(the\\s+)?(sheets?|tabs?|modules?|files?|documents?|areas?|sections?|features?)',
  'across', 'overall', 'in\\s+total', 'altogether', 'everything', 'whole\\s+(document|sheet|project)',
].join('|') + ')\\b', 'i');
// "all (positive) test cases": every test case sheet, unless one is named ("all login test cases")
const ALL_TEST_CASES = /\ball\s+(of\s+)?(the\s+)?([a-z-]+\s+){0,2}(test\s*cases?|tests)\b/i;
// Result/status words: only sheets with a result column can answer these
const RESULT_WORDS = /\b(fail(ed|ing|s)?|pass(ed|ing|es)?|blocked|status|results?|mismatch(ed|es)?|match(ed|es|ing)?|differ|executed|priority|priorities)\b/i;
// Follow-ups that need the earlier conversation: "only the failed ones", "what about
// register?", or just one or two words ("login only")
const REFERS_BACK = /\b(them|those|these|it|its|that|this|they|their|ones?|more|also|only|same|other|another|again|instead|rest|previous|above|earlier)\b|^\s*(and|or|but|what about|how about|same for|for|in)\b|^\s*\S+(\s+\S+)?\s*\??\s*$/i;
// List questions need EVERY matching row, not just the TOP_K closest chunks: lists,
// counts ("how many") and result checks ("failed", "not matched"), which compare all rows.
const LIST_INTENT = new RegExp('\\b(' + [
  'all', 'every', 'each', 'list', 'entire', 'complete', 'full', 'whole', 'how many', 'give me', 'show me',
  // "give login test cases": a verb + plural asks for several, without "all" or "me"
  '(give|show|get|display|provide|fetch|send|need|want)\\b[^.?!]*\\b(test\\s*cases|tests|scenarios|cases)',
  // "negative test cases": a kind of test case means every one of that kind
  '(positive|negative)\\s+(test\\s*cases?|tests|cases?)',
  'fail(ed|ing|s)?', 'pass(ed|ing|es)?', 'blocked',
  // ...but not "status code" or "expected result", which ask about one test's details
  'status(?!\\s*codes?)', '(?<!expected\\s)results?', 'priority', 'priorities', 'high', 'medium', 'low',
  'mismatch(ed|es)?', '(not|n.t|un)\\s*match(ed|es|ing)?', 'match(ed|es|ing)?', 'differ(s|ent|ence)?', 'compare[ds]?',
].join('|') + ')\\b', 'i');

// Greetings, test pings and one-word replies: answered in code with example questions
const NOT_A_QUESTION = new RegExp('^\\s*(' + [
  'test(ing)?', 'hi+', 'hello', 'hey', 'yo', 'ok(ay)?', 'k', 'thanks?', 'thank you', 'thx', 'yes', 'no', 'cool',
  'good( morning| afternoon| evening)?', 'bye', 'hmm+', '\\?+', '\\.+',
].join('|') + ')[\\s!.?]*$', 'i');

// Words that say which rows, not which topic: "give me the medium priority test cases"
const FILTER_ONLY_WORDS = new RegExp('^(' + [
  'give', 'show', 'get', 'list', 'display', 'provide', 'fetch', 'find', 'send', 'need', 'want', 'please', 'can', 'you',
  'me', 'i', 'the', 'a', 'an', 'all', 'of', 'with', 'which', 'what', 'are', 'is', 'have', 'has', 'that', 'there',
  'test', 'tests', 'case', 'cases', 'testcases?', 'priority', 'priorities', 'high', 'medium', 'low', 'p[0-4]',
  'positive', 'negative', // the kind of test case (a type column, or decided by the AI)
  'lists?', 'every', 'my', 'our', 'documents?', 'docs?',
  'fail(ed|ing|s)?', 'pass(ed|ing|es)?', 'blocked', 'result', 'results', 'status', 'and', 'or', 'only', 'ones?',
].join('|') + ')$', 'i');
const isFilterOnly = (text) => (text.toLowerCase().match(/[a-z0-9]+/g) || []).every((w) => FILTER_ONLY_WORDS.test(w));

export { ALL_SOURCES_INTENT, ALL_TEST_CASES, RESULT_WORDS, REFERS_BACK, LIST_INTENT, NOT_A_QUESTION, isFilterOnly };
