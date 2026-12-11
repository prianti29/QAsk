// Tests for public/chat-export.js: a saved chat as a Markdown file.
import { describe, it, expect } from 'vitest';
import '../../public/chat-export.js';

const { chatToMarkdown, chatFileName } = globalThis.ChatExport;
const DATE = new Date(2026, 11, 11, 9, 5);

const chat = {
  created: new Date(2026, 11, 10, 14, 30).getTime(),
  turns: [
    {
      question: 'Which login tests failed?',
      mode: 'ask',
      scope: ['opencart-login.csv'],
      text: '| ID | Title |\n|---|---|\n| TC_LF_012 | Lockout |',
      sources: { sources: [{ id: 'opencart-login.csv#TC_LF_012' }, { id: 'opencart-login.csv#TC_LF_018' }] },
    },
    { question: 'lockout', mode: 'search', results: [{ id: 'opencart-login.csv#TC_LF_012' }] },
    { question: 'and register?', mode: 'ask', failed: 'Failed to fetch' },
    { question: 'more', mode: 'ask', text: '', error: 'Gemini is very busy' },
    { question: 'Compare runs: a.csv → b.csv', mode: 'compare', text: '**Comparing a.csv with b.csv**' },
  ],
};

describe('chatToMarkdown', () => {
  const md = chatToMarkdown(chat, DATE);

  it('starts with the first question, the dates and the number of questions', () => {
    expect(md.split('\n').slice(0, 3)).toEqual([
      '# QAsk chat: Which login tests failed?',
      '',
      'Exported 2026-12-11 09:05 · started 2026-12-10 14:30 · 5 questions',
    ]);
  });

  it('writes each answer under its numbered question, with what it asked about and its sources', () => {
    expect(md).toContain([
      '## 1. Which login tests failed?', '', '*Asked about: opencart-login.csv*', '',
      '| ID | Title |', '|---|---|', '| TC_LF_012 | Lockout |', '',
      '*Sources (2):* `opencart-login.csv#TC_LF_012`, `opencart-login.csv#TC_LF_018`',
    ].join('\n'));
  });

  it('lists the chunks of a search-only turn', () => {
    expect(md).toContain('## 2. lockout\n\n*Search only (no AI answer). The closest chunks:*\n\n- `opencart-login.csv#TC_LF_012`');
  });

  it('keeps errors and empty answers', () => {
    expect(md).toContain('## 3. and register?\n\n**Error:** Failed to fetch');
    expect(md).toContain('## 4. more\n\n*No answer was received.*\n\n**Error:** Gemini is very busy');
  });

  it('includes run comparisons', () => {
    expect(md).toContain('## 5. Compare runs: a.csv → b.csv\n\n**Comparing a.csv with b.csv**');
  });

  it('shortens a long source list', () => {
    const many = Array.from({ length: 35 }, (_, i) => ({ id: `s#${i}` }));
    const out = chatToMarkdown({ turns: [{ question: 'q', mode: 'ask', text: 'a', sources: { sources: many } }] }, DATE);
    expect(out).toContain('*Sources (35):*');
    expect(out).toContain('and 5 more');
  });
});

describe('chatFileName', () => {
  it('names the file after the first question and the date', () => {
    expect(chatFileName(chat, 'md', DATE)).toBe('qask-chat-which-login-tests-failed-2026-12-11.md');
  });
  it('shortens long questions and copes with no turns', () => {
    expect(chatFileName({ turns: [{ question: 'Give me all of the high priority negative register test cases please' }] }, 'pdf', DATE))
      .toBe('qask-chat-give-me-all-of-the-high-priority-2026-12-11.pdf');
    expect(chatFileName({ turns: [] }, 'md', DATE)).toBe('qask-chat-chat-2026-12-11.md');
    expect(chatFileName({ turns: [{ question: '???' }] }, 'md', DATE)).toBe('qask-chat-chat-2026-12-11.md');
  });
});
