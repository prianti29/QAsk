// Export a whole chat as a Markdown file, e.g. to attach to a test report. (PDF uses the
// browser's print dialog, "Save as PDF", with the print styles in style.css.)
// Plain script: the page uses window.ChatExport, and the unit tests import this file and
// read globalThis.ChatExport.
(function () {
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = (d) => `${stamp(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

  // "qask-chat-which-login-tests-failed-2026-12-11.md"
  function chatFileName(chat, ext, date = new Date()) {
    // Whole words, up to 40 characters
    const words = String(chat?.turns?.[0]?.question || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    let slug = '';
    for (const w of words) {
      const next = slug ? `${slug}-${w}` : w;
      if (next.length > 40) break;
      slug = next;
    }
    slug ||= words[0]?.slice(0, 40) || 'chat';
    return `qask-chat-${slug}-${stamp(date)}.${ext}`;
  }

  // The documents a turn's answer was limited to ("Ask about"), if any
  const scopeLine = (scope) => (scope?.length ? `*Asked about: ${scope.join(', ')}*` : '');

  // The chunks an answer came from: "opencart-login.csv#TC_LF_012", … (long lists shortened)
  function sourcesLine(sources, max = 30) {
    const ids = (sources || []).map((s) => s.id).filter(Boolean);
    if (!ids.length) return '';
    const shown = ids.slice(0, max).map((id) => `\`${id}\``).join(', ');
    return `*Sources (${ids.length}):* ${shown}${ids.length > max ? ` and ${ids.length - max} more` : ''}`;
  }

  // chat: { turns: [{ question, mode, text, sources, results, error, failed, scope }], created }
  function chatToMarkdown(chat, date = new Date()) {
    const turns = chat?.turns || [];
    const out = [
      `# QAsk chat: ${turns[0]?.question || 'Untitled'}`,
      '',
      `Exported ${time(date)}${chat?.created ? ` · started ${time(new Date(chat.created))}` : ''} · ${turns.length} ${turns.length === 1 ? 'question' : 'questions'}`,
    ];
    turns.forEach((t, i) => {
      out.push('', '---', '', `## ${i + 1}. ${t.question}`);
      const scope = scopeLine(t.scope);
      if (scope) out.push('', scope);
      out.push('');
      if (t.failed) out.push(`**Error:** ${t.failed}`);
      else if (t.mode === 'search') {
        out.push('*Search only (no AI answer). The closest chunks:*', '');
        out.push(...(t.results || []).map((r) => `- \`${r.id}\``));
      } else {
        out.push(t.text?.trim() || '*No answer was received.*');
        if (t.error) out.push('', `**Error:** ${t.error}`);
        const sources = sourcesLine(t.sources?.sources);
        if (sources) out.push('', sources);
      }
    });
    return out.join('\n') + '\n';
  }

  globalThis.ChatExport = { chatToMarkdown, chatFileName };
})();
