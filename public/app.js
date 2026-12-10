const chat = document.getElementById('chat');
const form = document.getElementById('ask-form');
const input = document.getElementById('question');
const searchOnly = document.getElementById('search-only');

const examplesBox = document.getElementById('examples');
const EXAMPLES_SHOWN = 4;

// Show a random few of the example questions as buttons, with what they are about
let lastExamples = null;
function renderExamples(list, about = '') {
  lastExamples = { list, about };
  const picked = [...list].sort(() => Math.random() - 0.5).slice(0, EXAMPLES_SHOWN);
  const title = document.createElement('p');
  title.className = 'examples-title';
  title.textContent = about ? `Try asking about ${about}:` : '';
  title.hidden = !about;
  examplesBox.replaceChildren(title, ...picked.map((q) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = q;
    return b;
  }));
}

// One listener on the container, so it works for buttons added at any time
examplesBox.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  input.value = b.textContent;
  form.requestSubmit();
});

// Used if the server can't send examples
const FALLBACK_EXAMPLES = [
  'Which test cases check invalid login credentials?',
  'What happens after 5 failed login attempts?',
  'What warning messages show when registering with empty fields?',
  'Which P0 and P1 scenarios have no detailed test cases yet?',
];

// The newest uploaded file's questions if there is one, else the ones about docs/
function loadExamples() {
  return fetch('/api/examples', { headers: { 'x-app-password': localStorage.getItem('testdocs-password') || '' } })
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((data) => {
      exampleData = data;
      showScopeExamples();
    })
    .catch((err) => {
      console.warn('Could not load example questions, using defaults:', err.message);
      renderExamples(FALLBACK_EXAMPLES);
    });
}
loadExamples();

// The chosen file's questions; for all documents (or a file without its own) the newest
// upload's, else the ones about docs/
let exampleData = null;
function showScopeExamples() {
  if (!exampleData) return;
  const withQuestions = (exampleData.files || []).filter((f) => f.questions?.length);
  // One sheet: simple questions about that sheet
  const sheet = scope.length === 1 && scope[0].includes(' › ') ? sheetName(scope[0]) : '';
  if (sheet) {
    return renderExamples([`Give me all ${sheet} test cases`, `Which ${sheet} test cases failed?`,
      `List the negative ${sheet} test cases`, `Summarize what the ${sheet} tests cover`], scope[0]);
  }
  const chosen = withQuestions.find((f) => scope.includes(f.file)) || (scope.length ? null : withQuestions[0]);
  if (chosen) renderExamples(chosen.questions, chosen.file);
  else renderExamples(exampleData.questions?.length ? exampleData.questions : FALLBACK_EXAMPLES);
}

function addMessage(cls, text = '', scroll = true) {
  const div = document.createElement('div');
  div.className = 'msg ' + cls;
  div.textContent = text;
  chat.appendChild(div);
  if (scroll) div.scrollIntoView({ behavior: 'smooth' });
  return div;
}

// How many earlier turns are sent with each question, so follow-ups ("i want all of them") work
const HISTORY_SENT = 3;

// Conversations are kept in this browser (localStorage), so a reload doesn't clear them,
// and "New chat" puts the current one in the Chats list instead of deleting it.
// Each finished turn is saved as data and drawn again with the same code when opened.
// Storage can be missing or full (private windows, blocked site data): the chat still works.
// Storage keys keep the app's old name (TestDocs GPT), so saved chats survive the rename to QAsk
const STORE_KEY = 'testdocs-gpt.chats.v1';
const OLD_STORE_KEY = 'testdocs-gpt.chat.v1'; // one conversation, before the Chats list
const MAX_CHATS = 30;
const MAX_TURNS = 50;
let chats = [];      // [{ id, created, updated, turns: [...], scope: [files] }]
let current = null;  // the open chat; null for a new chat with no questions yet
const currentTurns = () => current?.turns ?? [];

function saveChats() {
  while (true) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ currentId: current?.id ?? null, chats }));
      return;
    } catch (err) {
      if (err.name !== 'QuotaExceededError') return console.warn('Could not save the chats:', err.message);
      // Storage full: drop the chat used longest ago, or else the open chat's older half
      const others = chats.filter((c) => c !== current);
      if (others.length) {
        const oldest = others.reduce((a, b) => (a.updated <= b.updated ? a : b));
        chats = chats.filter((c) => c !== oldest);
      } else if (current && current.turns.length > 1) {
        current.turns = current.turns.slice(Math.ceil(current.turns.length / 2));
      } else {
        return console.warn('Could not save the chats:', err.message);
      }
    }
  }
}

const validTurns = (list) => (Array.isArray(list) ? list.filter((t) => t && typeof t.question === 'string') : []);

function loadChats() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (saved && Array.isArray(saved.chats)) {
      chats = saved.chats.filter((c) => c && c.id).map((c) => ({ ...c, turns: validTurns(c.turns) }))
        .filter((c) => c.turns.length);
      current = chats.find((c) => c.id === saved.currentId) || null;
      return;
    }
    // The single saved conversation from before becomes the first chat in the list
    const old = validTurns(JSON.parse(localStorage.getItem(OLD_STORE_KEY) || '[]'));
    if (old.length) {
      current = { id: newId(), created: Date.now(), updated: Date.now(), turns: old };
      chats = [current];
      saveChats();
    }
    localStorage.removeItem(OLD_STORE_KEY);
  } catch {
    chats = [];
    current = null;
  }
}

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Add a finished turn to the open chat (a new chat is created by its first question)
function recordTurn(turn) {
  if (!current) {
    current = { id: newId(), created: Date.now(), turns: [], scope };
    chats.push(current);
  }
  current.turns.push(turn);
  if (current.turns.length > MAX_TURNS) current.turns.shift();
  current.updated = Date.now();
  while (chats.length > MAX_CHATS) {
    const others = chats.filter((c) => c !== current);
    chats = chats.filter((c) => c !== others.reduce((a, b) => (a.updated <= b.updated ? a : b)));
  }
  saveChats();
  renderChatList();
}

// Follow-up history: the last few turns that got an answer
const sameScope = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

function historyFrom(list) {
  return list.filter((t) => t.mode === 'ask' && t.text && !t.error)
    .slice(-HISTORY_SENT).map((t) => ({ question: t.question, answer: t.text }));
}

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

const askButton = form.querySelector('button[type="submit"]');
const newChatButton = document.getElementById('new-chat');
const chatList = document.getElementById('chat-list');
let busy = false;
function setBusy(value) {
  busy = value;
  askButton.disabled = busy;
  input.disabled = busy;
  // Switching chats mid-answer would save the answer into the wrong chat
  newChatButton.disabled = busy;
  chatList.classList.toggle('busy', busy);
  if (!busy) input.focus();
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

// Show a chat (or an empty new chat when c is null) and make it the one questions go to
function showChat(c) {
  current = c;
  // An old chat asks about what it asked about before; a new chat keeps the current choice
  if (c) setScope(Array.isArray(c.scope) ? c.scope : [], false);
  pendingDelete = null;
  chat.replaceChildren();
  currentTurns().forEach(renderTurn);
  if (chat.lastElementChild) chat.lastElementChild.scrollIntoView({ block: 'end' });
  saveChats();
  renderChatList();
}

const chatTitle = (c) => c.turns[0]?.question || 'Untitled chat';

// "Today", "Yesterday", "Previous 7 days", … by when a chat was last used
function dateGroup(time, now = new Date()) {
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(new Date(time))) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'Previous 7 days';
  if (days < 30) return 'Previous 30 days';
  return 'Older';
}

const TRASH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';
let pendingDelete = null; // the chat whose row is asking "Delete?"

function deleteChat(c) {
  chats = chats.filter((x) => x !== c);
  pendingDelete = null;
  if (c === current) showChat(null);
  else { saveChats(); renderChatList(); }
}

function button(className, text, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

// The sidebar list: grouped by date, newest first. Click a chat to open it;
// the bin icon asks to confirm in the row itself.
function renderChatList() {
  const sorted = [...chats].sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const out = [];
  let group = null;
  for (const c of sorted) {
    const g = dateGroup(c.updated || c.created);
    if (g !== group) {
      group = g;
      const h = document.createElement('h2');
      h.className = 'chat-group';
      h.textContent = g;
      out.push(h);
    }
    const row = document.createElement('div');
    row.className = 'chat-item' + (c === current ? ' current' : '');

    if (c === pendingDelete) {
      row.classList.add('confirming');
      const ask = document.createElement('span');
      ask.className = 'chat-confirm-text';
      ask.textContent = 'Delete this chat?';
      const yes = button('chat-confirm-yes', 'Delete', () => deleteChat(c));
      const no = button('chat-confirm-no', 'Cancel', () => { pendingDelete = null; renderChatList(); });
      row.append(ask, yes, no);
      out.push(row);
      continue;
    }

    const open = button('chat-open', chatTitle(c), () => {
      if (busy) return;
      if (c !== current) showChat(c);
      closeDrawer();
      input.focus();
    });
    open.title = chatTitle(c);
    if (c === current) open.setAttribute('aria-current', 'page');
    const del = button('chat-delete icon-btn', '', () => {
      if (busy) return;
      pendingDelete = c;
      renderChatList();
      chatList.querySelector('.chat-confirm-no')?.focus();
    });
    del.innerHTML = TRASH_ICON;
    del.title = 'Delete chat';
    del.setAttribute('aria-label', `Delete chat: ${chatTitle(c)}`);
    row.append(open, del);
    out.push(row);
  }
  if (!out.length) {
    const empty = document.createElement('p');
    empty.className = 'chat-empty';
    empty.textContent = 'Your chats will appear here.';
    out.push(empty);
  }
  // "Delete all" asks first, in a row at the top of the list
  if (confirmClearAll && chats.length) {
    const row = document.createElement('div');
    row.className = 'chat-item confirming';
    const ask = document.createElement('span');
    ask.className = 'chat-confirm-text';
    ask.textContent = `Delete all ${chats.length} ${chats.length === 1 ? 'chat' : 'chats'}?`;
    row.append(ask,
      button('chat-confirm-yes', 'Delete all', clearAllChats),
      button('chat-confirm-no', 'Cancel', () => { confirmClearAll = false; renderChatList(); }));
    out.unshift(row);
  }
  document.getElementById('chats-head').hidden = !chats.length;
  chatList.replaceChildren(...out);
}

let confirmClearAll = false;
function clearAllChats() {
  confirmClearAll = false;
  chats = [];
  showChat(null); // saves the empty list
}
document.getElementById('clear-chats').addEventListener('click', () => {
  if (busy || !chats.length) return;
  pendingDelete = null;
  confirmClearAll = true;
  renderChatList();
  chatList.querySelector('.chat-confirm-no')?.focus();
});

// ---- Sidebar: open/closed on wide screens (remembered), a drawer on phones ----
const SIDEBAR_KEY = 'testdocs-gpt.sidebar';
const phone = window.matchMedia('(max-width: 800px)');
const scrim = document.getElementById('scrim');

function setSidebar(open) {
  if (phone.matches) {
    document.body.classList.toggle('drawer-open', open);
    scrim.hidden = !open;
    if (open) newChatButton.focus();
  } else {
    document.body.classList.toggle('sidebar-collapsed', !open);
    try { localStorage.setItem(SIDEBAR_KEY, open ? 'open' : 'closed'); } catch { /* not saved: fine */ }
  }
}
function closeDrawer() {
  if (phone.matches) setSidebar(false);
}
try {
  if (localStorage.getItem(SIDEBAR_KEY) === 'closed') document.body.classList.add('sidebar-collapsed');
} catch { /* storage blocked: sidebar starts open */ }

document.getElementById('sidebar-open').addEventListener('click', () => setSidebar(true));
document.getElementById('sidebar-close').addEventListener('click', () => setSidebar(false));
scrim.addEventListener('click', () => setSidebar(false));
phone.addEventListener('change', () => { document.body.classList.remove('drawer-open'); scrim.hidden = true; });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (pendingDelete || confirmClearAll) { pendingDelete = null; confirmClearAll = false; renderChatList(); }
  else if (document.body.classList.contains('drawer-open')) setSidebar(false);
});

// New chat: the current one stays in the list
newChatButton.addEventListener('click', () => {
  if (busy) return;
  if (current) showChat(null);
  if (lastExamples) renderExamples(lastExamples.list, lastExamples.about);
  input.value = '';
  closeDrawer();
  input.focus();
});


// Calls the API. If the server has a password (APP_PASSWORD), ask for it once,
// keep it in this browser and try again. ask: false = don't prompt, just return the 401.
const PASSWORD_KEY = 'testdocs-password';
async function api(url, init = {}, { ask = true } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      ...init,
      headers: { ...init.headers, 'x-app-password': localStorage.getItem(PASSWORD_KEY) || '' },
    });
    // Just unlocked with a password: the documents list can load now
    if (attempt && res.status !== 401) setTimeout(loadDocs);
    if (res.status !== 401 || !ask) return res;
    const password = window.prompt(attempt ? 'Wrong password. Try again:' : 'This app needs a password:');
    if (!password) throw new Error('A password is needed to use this app.');
    localStorage.setItem(PASSWORD_KEY, password);
  }
}
const post = (url, body) => api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// ---- Documents: the list in the sidebar, upload (button, paperclip or drop), delete ----
const docsList = document.getElementById('docs-list');
const docsCount = document.getElementById('docs-count');
const fileInput = document.getElementById('file-input');
const uploadStatus = document.getElementById('upload-status');
const dropOverlay = document.getElementById('drop-overlay');
const SHEET_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M10 10v9"/></svg>';
const FILE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
let docs = { files: [], supported: [], maxBytes: 4 * 1024 * 1024 };
let pendingDocDelete = null; // the file whose row is asking "Delete?"
let uploading = false;

function showUploadStatus(text, kind = '') {
  uploadStatus.hidden = !text;
  uploadStatus.textContent = text;
  uploadStatus.className = `upload-status ${kind}`;
}

async function loadDocs(ask = false) {
  try {
    const res = await api('/api/files', {}, { ask });
    if (res.status === 401) {
      docsList.innerHTML = '<li class="chat-empty">Ask a question to unlock (password).</li>';
      return;
    }
    docs = await res.json();
    if (docs.supported?.length) fileInput.accept = docs.supported.join(',');
    renderDocs();
  } catch { /* offline: keep the old list */ }
}

function renderDocs() {
  docsCount.textContent = docs.files.length ? `(${docs.files.length})` : '';
  renderScope();
  const rows = docs.files.flatMap((f) => {
    const li = document.createElement('li');
    li.className = 'doc-item';
    if (f.name === pendingDocDelete) {
      li.classList.add('confirming');
      const ask = document.createElement('span');
      ask.className = 'chat-confirm-text';
      ask.textContent = 'Delete this file?';
      li.title = f.name;
      li.append(ask,
        button('chat-confirm-yes', 'Delete', () => deleteDoc(f.name)),
        button('chat-confirm-no', 'Cancel', () => { pendingDocDelete = null; renderDocs(); }));
      return li;
    }
    const name = document.createElement('span');
    name.className = 'doc-name';
    name.innerHTML = FILE_ICON;
    name.append(f.name);
    name.title = `${f.name}: ${f.chunks} ${f.chunks === 1 ? 'chunk' : 'chunks'}${f.builtIn ? ' (comes with the app)' : ''}`;
    li.append(name);
    if (!f.builtIn) {
      const del = button('chat-delete icon-btn', '', () => {
        pendingDocDelete = f.name;
        renderDocs();
        docsList.querySelector('.chat-confirm-no')?.focus();
      });
      del.innerHTML = TRASH_ICON;
      del.title = 'Delete document';
      del.setAttribute('aria-label', `Delete document: ${f.name}`);
      li.append(del);
    }
    // A workbook's sheets, listed under it like separate files
    const sheets = (f.sheets || []).map((sh) => {
      const item = document.createElement('li');
      item.className = 'doc-item doc-sheet';
      const label = document.createElement('span');
      label.className = 'doc-name';
      label.innerHTML = SHEET_ICON;
      label.append(sheetName(sh.source));
      label.title = `${sh.source}: ${sh.rows} rows`;
      item.append(label);
      return item;
    });
    return [li, ...sheets];
  });
  if (!rows.length) {
    const empty = document.createElement('li');
    empty.className = 'chat-empty';
    empty.textContent = 'No documents yet. Upload test cases, plans or bug reports.';
    rows.push(empty);
  }
  docsList.replaceChildren(...rows);
}

// ---- "Ask about": which documents answers come from (all, one file, or a new upload) ----
const scopeSelect = document.getElementById('scope');
let scope = []; // file names; empty = all documents

// Every name the picker can hold: files, and the sheets of workbooks
const scopeNames = () => new Set(docs.files.flatMap((f) => [f.name, ...(f.sheets || []).map((s) => s.source)]));
// "Pengine_API_TestCases.xlsx › Products" -> "Products"
const sheetName = (source) => source.split(' › ').at(-1);

function setScope(files, save = true) {
  const known = scopeNames();
  // Before the list has loaded every name is kept; later, deleted files drop out
  scope = docs.files.length ? files.filter((f) => known.has(f)) : [...files];
  if (save && current) { current.scope = scope; saveChats(); }
  renderScope();
  showScopeExamples();
}

function renderScope() {
  if (docs.files.length) {
    const known = scopeNames();
    const kept = scope.filter((f) => known.has(f));
    if (kept.length !== scope.length) scope = kept;
  }
  const option = (value, text, title = text) => Object.assign(document.createElement('option'), { value, textContent: text, title });
  const options = [option('', 'All documents')];
  if (scope.length > 1) options.push(option('__several', `${scope.length} files: ${scope.join(', ')}`));
  for (const f of docs.files) {
    if (!f.sheets) { options.push(option(f.name, f.name)); continue; }
    // A workbook: the whole file, then each sheet as its own entry, like separate CSV files
    options.push(option(f.name, `${f.name} (all ${f.sheets.length} sheets)`),
      ...f.sheets.map((sh) => option(sh.source, sh.source)));
  }
  scopeSelect.replaceChildren(...options);
  scopeSelect.value = scope.length > 1 ? '__several' : scope[0] || '';
  scopeSelect.title = scope.length ? `Answers come only from: ${scope.join(', ')}` : 'Answers come from all documents';
  scopeSelect.closest('.scope').classList.toggle('limited', scope.length > 0);
}

scopeSelect.addEventListener('change', () => {
  if (scopeSelect.value === '__several') return;
  setScope(scopeSelect.value ? [scopeSelect.value] : []);
});

async function deleteDoc(name) {
  pendingDocDelete = null;
  try {
    const res = await api(`/api/files/${encodeURIComponent(name)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    showUploadStatus(`Deleted ${name}.`, 'ok');
    loadExamples(); // its example questions are gone too
  } catch (err) {
    showUploadStatus(err.message, 'error');
  }
  loadDocs();
}

const extOf = (name) => (name.match(/\.[^.]+$/)?.[0] || '').toLowerCase();

// One file at a time: each is read, split and indexed on the server before the next
async function uploadFiles(files) {
  if (uploading || !files.length) return;
  uploading = true;
  const added = [];
  const addedNames = [];
  const failed = [];
  try {
    for (const [i, file] of [...files].entries()) {
      const count = files.length > 1 ? ` (${i + 1} of ${files.length})` : '';
      if (docs.supported.length && !docs.supported.includes(extOf(file.name))) {
        failed.push(`${file.name}: this file type can't be read`);
        continue;
      }
      if (file.size > docs.maxBytes) {
        failed.push(`${file.name}: too big (limit ${Math.round(docs.maxBytes / 1024 / 1024)} MB)`);
        continue;
      }
      const big = file.size > 200 * 1024 ? ' Large files take a minute or two.' : '';
      showUploadStatus(`Reading and indexing ${file.name}${count}…${big}`, 'busy');
      try {
        const res = await api('/api/files', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) },
          body: file,
        });
        const data = await res.json().catch(() => ({ error: `Upload failed (${res.status})` }));
        if (!res.ok) throw new Error(data.error);
        added.push(`${data.name} (${data.chunks} ${data.chunks === 1 ? 'chunk' : 'chunks'})`);
        addedNames.push(data.name);
      } catch (err) {
        failed.push(err.message);
      }
    }
    // Example questions about the (last) new file, so the buttons ask about it
    // New documents: the chat now answers from them (the picker can switch back to all)
    if (addedNames.length) {
      await loadDocs(); // the picker must know the new files first
      setScope(addedNames);
    }
    const newest = addedNames.at(-1);
    if (newest) {
      showUploadStatus(`Writing example questions about ${newest}…`, 'busy');
      try {
        const res = await api(`/api/files/${encodeURIComponent(newest)}/examples`, { method: 'POST' });
        const data = await res.json();
        if (res.ok && data.questions?.length) renderExamples(data.questions, data.file);
      } catch { /* keep the old buttons */ }
    }
  } finally {
    uploading = false;
    fileInput.value = '';
  }
  const parts = [];
  if (added.length) {
    parts.push(`Added ${added.join(', ')}. Answers now come from ${added.length > 1 ? 'these files' : 'this file'} only; choose "All documents" in "Ask about" to use everything.`);
  }
  if (failed.length) parts.push(failed.join(' · '));
  showUploadStatus(parts.join(' '), failed.length ? 'error' : 'ok');
  loadDocs();
}

for (const id of ['upload-btn', 'attach-btn']) {
  document.getElementById(id).addEventListener('click', () => fileInput.click());
}
fileInput.addEventListener('change', () => uploadFiles(fileInput.files));

// Drop files anywhere on the page
let dragDepth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
window.addEventListener('dragenter', (e) => { if (hasFiles(e)) { dragDepth++; dropOverlay.hidden = false; } });
window.addEventListener('dragleave', (e) => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; dropOverlay.hidden = true; } });
window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.hidden = true;
  uploadFiles(e.dataTransfer.files);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && pendingDocDelete) { pendingDocDelete = null; renderDocs(); }
});
// Start: the saved chats, then the documents (which fill the "Ask about" picker)
loadChats();
showChat(current);
loadDocs();

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const question = input.value.trim();
  if (!question || askButton.disabled) return;
  input.value = '';
  addMessage('user', question);
  const bot = addMessage('bot');
  let loading = addLoading(bot, 'Searching your documents…');
  setBusy(true);
  const turn = { question, mode: searchOnly.checked ? 'search' : 'ask', scope: [...scope] };

  try {
    if (turn.mode === 'search') {
      const res = await post('/api/search', { question, files: scope });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      loading.remove();
      bot.textContent = 'Search-only mode: these are the closest chunks (no AI answer).';
      renderSources(bot, data, { open: true });
      turn.results = data;
      return;
    }

    // Follow-ups only build on earlier questions about the same documents: after switching
    // "Ask about" from OpenCart to Pengine, "give me failed test cases" means Pengine's
    const sameDocs = currentTurns().filter((t) => sameScope(t.scope || [], scope));
    const res = await post('/api/ask', { question, history: historyFrom(sameDocs), files: scope });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let answerText = '';
    bot.classList.add('markdown');
    const answer = document.createElement('div');
    bot.appendChild(answer);

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line) continue;
        const evt = JSON.parse(line);
        if (evt.type === 'status' && !answerText) loading.set(evt.status);
        if (evt.type === 'restart') {
          // The AI was busy and starts the answer again: drop the half-written one
          answerText = '';
          answer.innerHTML = '';
          loading.remove();
          loading = addLoading(bot, evt.status);
          bot.insertBefore(bot.lastChild, answer); // the indicator goes where the answer starts
        }
        if (evt.type === 'text') {
          if (!answerText) loading.remove(); // first words arrived: hide the indicator
          answerText += evt.text;
          renderMarkdown(answer, answerText);
        }
        if (evt.type === 'sources') {
          turn.sources = evt;
          renderSources(bot, evt.sources, { ...evt, question });
        }
        if (evt.type === 'error') {
          turn.error = evt.error;
          loading.remove();
        }
      }
      bot.scrollIntoView({ block: 'end' });
    }
    loading.remove();
    turn.text = answerText;
    finishAnswer(bot, answer, answerText, turn.error);
  } catch (err) {
    loading.remove();
    bot.classList.add('error');
    bot.textContent = 'Error: ' + err.message;
    turn.failed = err.message;
  } finally {
    recordTurn(turn);
    setBusy(false);
  }
});
