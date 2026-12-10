// Drawing answers: Markdown, tables with Copy/Excel/CSV buttons, sources and the loading line.
// Plain script, loaded by index.html in this order: chat-store.js, render.js, sidebar.js,
// documents.js, app.js. They share top-level names, so each uses the others only inside functions.

// Some models write a whole table on one line ("| ID | Title | | --- | --- | | TC_1 | … |")
// or break a cell over several lines. Both stop Markdown from seeing a table, so repair them.
function fixTables(text) {
  // A line inside a table that doesn't start with "|" continues the cell above
  const lines = [];
  for (const line of text.split('\n')) {
    const prev = lines[lines.length - 1];
    if (prev && prev.trimStart().startsWith('|') && !prev.trimEnd().endsWith('|') && line.trim() && !line.trimStart().startsWith('|')) {
      lines[lines.length - 1] = prev + '<br>' + line.trim();
    } else lines.push(line);
  }
  return lines.map((line, i) => {
    const t = line.trim();
    if (!t.startsWith('|') || lines[i - 1]?.trimStart().startsWith('|')) return line;
    const cells = t.split('|').slice(1); // [cell, cell, ..., ''] when the line ends with "|"
    const n = cells.findIndex((c) => !c.trim()); // header width: cells before the first empty one
    if (n < 1 || cells.length <= n + 2) return line; // a normal single row
    const rows = [];
    for (let k = 0; k + n <= cells.length; k += n + 1) {
      if (k > 0 && cells[k - 1].trim()) return line; // rows must be joined by "| |": not a squashed table
      rows.push(cells.slice(k, k + n));
    }
    if (rows.length < 2) return line;
    rows[1] = rows[1].map(() => ' --- '); // the separator row (models sometimes garble it)
    return rows.map((r) => '|' + r.join('|') + '|').join('\n');
  }).join('\n');
}

// Render the AI's Markdown (tables, lists, bold) as HTML. DOMPurify strips anything
// unsafe, because the text comes from an AI and from your documents.
function renderMarkdown(el, text) {
  if (window.marked && window.DOMPurify) {
    el.innerHTML = DOMPurify.sanitize(marked.parse(fixTables(text)));
    // Citations like [TC_LF_001](opencart-login.csv#TC_LF_001) are not real pages:
    // turn non-web links into plain text so a click doesn't leave the chat.
    el.querySelectorAll('a').forEach((a) => {
      if (/^https?:\/\//i.test(a.getAttribute('href') || '')) {
        a.target = '_blank';
        a.rel = 'noopener';
      } else {
        a.replaceWith(document.createTextNode(a.textContent));
      }
    });
  } else {
    el.textContent = text; // libraries failed to load: show plain text
  }
}

// "Copy table", "Download Excel" and "Download CSV" under each answer table, for test reports.
// Added once the answer has finished, because each streamed piece re-renders the tables.
function flash(button, text) {
  const original = button.dataset.label || (button.dataset.label = button.textContent);
  button.textContent = text;
  clearTimeout(button._flash);
  button._flash = setTimeout(() => { button.textContent = original; }, 1500);
}

// Put both HTML (Excel, Word, Jira and email keep the formatting) and plain text on the clipboard
async function copyRich(html, text, button) {
  try {
    if (window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      })]);
    } else {
      await navigator.clipboard.writeText(text);
    }
    flash(button, 'Copied ✓');
  } catch (err) {
    console.warn('Could not copy:', err);
    flash(button, 'Copy failed');
  }
}

function copyTable(table, button) {
  copyRich(table.outerHTML, TableExport.toTsv(TableExport.tableToRows(table)), button);
}

// "Copy answer" under answers without a table: the whole answer, as it looks, for a
// report or ticket. Answers with a table get the table buttons instead.
function addAnswerTools(answer) {
  if (!window.TableExport || answer.querySelector('table')) return;
  const bar = document.createElement('div');
  bar.className = 'answer-tools';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = 'Copy answer';
  copy.addEventListener('click', () => {
    const clean = answer.cloneNode(true);
    clean.querySelectorAll('.table-tools').forEach((b) => b.remove());
    copyRich(clean.innerHTML, TableExport.answerToText(clean), copy);
  });
  bar.append(copy);
  answer.after(bar);
}

function saveFile(data, type, ext) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = TableExport.exportFileName(ext);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadCsv(table) {
  // The byte-order mark makes Excel read the file as UTF-8 (so "…" and "✓" survive)
  saveFile('﻿' + TableExport.toCsv(TableExport.tableToRows(table)), 'text/csv;charset=utf-8', 'csv');
}

function downloadXlsx(table) {
  saveFile(TableExport.toXlsx(TableExport.tableToRows(table)),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx');
}

function addTableTools(el) {
  if (!window.TableExport) return;
  const button = (text, onClick, title) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    if (title) b.title = title;
    b.addEventListener('click', () => onClick(b));
    return b;
  };
  el.querySelectorAll('table').forEach((table) => {
    const bar = document.createElement('div');
    bar.className = 'table-tools';
    bar.append(
      button('Copy table', (b) => copyTable(table, b), 'Copy the table, then paste it into Excel or Google Sheets'),
      button('Download Excel', () => downloadXlsx(table), 'Save as an .xlsx file'),
      button('Download CSV', () => downloadCsv(table), 'Save as a .csv file'),
    );
    table.after(bar);
  });
}

// Sources under an answer: one short line that opens into the full list on click,
// so a 90-row answer doesn't end with 90 lines of chunk names.
function renderSources(parent, sources, info = {}) {
  const box = document.createElement('div');
  box.className = 'sources';

  const notes = [];
  if (info.searchQuery && info.searchQuery !== info.question) notes.push(`Searched for: "${info.searchQuery}"`);
  if (info.listOf?.filters) notes.push(`Filtered by ${info.listOf.filters}: ${info.listOf.matched} of ${info.listOf.total} rows of ${info.listOf.source}`);
  else if (info.listOf) {
    const { sent, total, source } = info.listOf;
    notes.push(sent === total ? `Sent all ${total} rows of ${source}` : `Sent ${sent} of ${total} rows of ${source} (the closest to the question)`);
  }
  if (notes.length) {
    const note = document.createElement('div');
    note.className = 'sources-note';
    note.textContent = notes.join(' · ');
    box.appendChild(note);
  }
  if (!sources.length) {
    parent.appendChild(box);
    return;
  }

  // "23 from opencart-login.csv" or "94 from 4 files"
  const perFile = new Map();
  for (const s of sources) perFile.set(s.source, (perFile.get(s.source) || 0) + 1);
  const list = document.createElement('details');
  list.className = 'sources-list';
  const head = document.createElement('summary');
  head.textContent = perFile.size === 1
    ? `Sources: ${sources.length} from ${[...perFile.keys()][0]}`
    : `Sources: ${sources.length} from ${perFile.size} files (${[...perFile].map(([f, n]) => `${f} ${n}`).join(', ')})`;
  list.appendChild(head);
  list.open = Boolean(info.open); // search-only mode shows the chunks right away

  for (const s of sources) {
    const d = document.createElement('details');
    d.className = 'chunk';
    const sum = document.createElement('summary');
    sum.textContent = s.similarity == null
      ? s.id
      : `${s.id}  (meaning ${Number(s.similarity).toFixed(3)} · keywords ${Number(s.keyword).toFixed(2)})`;
    const pre = document.createElement('pre');
    pre.textContent = s.text;
    d.append(sum, pre);
    list.appendChild(d);
  }
  box.appendChild(list);
  parent.appendChild(box);
}

// "Thinking" line until the first words arrive: a magnifier scanning a page and shimmering status,
// with no bubble around it (the bubble appears with the answer).
const DOC_SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true">'
  + '<path class="page" d="M5 2.5h9l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 20V4a1.5 1.5 0 0 1 1-1.5zM14 2.5V7h4M7.5 10h6M7.5 13.5h4"/>'
  + '<g class="lens"><circle cx="15.5" cy="15.5" r="3.2"/><path d="m18 18 3 3"/></g></svg>';
function addLoading(parent, text) {
  const box = document.createElement('div');
  box.className = 'loading';
  box.setAttribute('role', 'status');
  const icon = document.createElement('span');
  icon.className = 'doc-search';
  icon.innerHTML = DOC_SEARCH;
  const label = document.createElement('span');
  label.className = 'shimmer';
  label.textContent = text;
  box.append(icon, label);
  parent.appendChild(box);
  parent.classList.add('thinking');
  return {
    set: (t) => { label.textContent = t; },
    remove: () => { box.remove(); parent.classList.remove('thinking'); },
  };
}

// Draw a saved turn again (on page load): same look as when it was first answered
function renderTurn(t) {
  addMessage('user', t.question, false);
  const bot = addMessage('bot', '', false);
  if (t.failed) {
    bot.classList.add('error');
    bot.textContent = 'Error: ' + t.failed;
    return;
  }
  if (t.mode === 'search') {
    bot.textContent = 'Search-only mode: these are the closest chunks (no AI answer).';
    renderSources(bot, t.results || [], { open: true });
    return;
  }
  bot.classList.add('markdown');
  const answer = document.createElement('div');
  bot.appendChild(answer);
  if (t.text) renderMarkdown(answer, t.text);
  if (t.sources) renderSources(bot, t.sources.sources || [], { ...t.sources, question: t.question });
  finishAnswer(bot, answer, t.text, t.error);
}

// After an answer: export buttons, or say what went wrong
function finishAnswer(bot, answer, answerText, error) {
  if (answerText) {
    addTableTools(answer);
    addAnswerTools(answer);
  }
  const note = error ? 'Error: ' + error : !answerText ? 'No answer was received. Please try again.' : '';
  if (note) {
    // An error from the server, or a stream that ended without any answer
    // (e.g. a dropped connection): say so instead of leaving an empty bubble.
    const div = document.createElement('div');
    div.className = 'error';
    div.textContent = note;
    bot.appendChild(div);
  }
}
