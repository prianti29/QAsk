const chat = document.getElementById('chat');
const form = document.getElementById('ask-form');
const input = document.getElementById('question');
const searchOnly = document.getElementById('search-only');

const examplesBox = document.getElementById('examples');
const EXAMPLES_SHOWN = 4;

// Show a random few of the example questions as buttons
function renderExamples(list) {
  const picked = [...list].sort(() => Math.random() - 0.5).slice(0, EXAMPLES_SHOWN);
  examplesBox.replaceChildren(...picked.map((q) => {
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

fetch('/api/examples')
  .then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  })
  .then((list) => renderExamples(Array.isArray(list) && list.length ? list : FALLBACK_EXAMPLES))
  .catch((err) => {
    console.warn('Could not load example questions, using defaults:', err.message);
    renderExamples(FALLBACK_EXAMPLES);
  });

function addMessage(cls, text = '') {
  const div = document.createElement('div');
  div.className = 'msg ' + cls;
  div.textContent = text;
  chat.appendChild(div);
  div.scrollIntoView({ behavior: 'smooth' });
  return div;
}

// Earlier turns, sent with each question so follow-ups ("i want all of them") work.
const history = [];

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

// Sources under an answer: one short line that opens into the full list on click,
// so a 90-row answer doesn't end with 90 lines of chunk names.
function renderSources(parent, sources, info = {}) {
  const box = document.createElement('div');
  box.className = 'sources';

  const notes = [];
  if (info.searchQuery && info.searchQuery !== info.question) notes.push(`Searched for: "${info.searchQuery}"`);
  if (info.listOf?.filters) notes.push(`Filtered by ${info.listOf.filters}: ${info.listOf.matched} of ${info.listOf.total} rows of ${info.listOf.source}`);
  else if (info.listOf) notes.push(`Sent all ${info.listOf.sent} of ${info.listOf.total} rows of ${info.listOf.source}`);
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
function setBusy(busy) {
  askButton.disabled = busy;
  input.disabled = busy;
  if (!busy) input.focus();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const question = input.value.trim();
  if (!question || askButton.disabled) return;
  input.value = '';
  addMessage('user', question);
  const bot = addMessage('bot');
  const loading = addLoading(bot, 'Searching your documents…');
  setBusy(true);

  try {
    if (searchOnly.checked) {
      const res = await fetch('/api/search', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      loading.remove();
      bot.textContent = 'Search-only mode: these are the closest chunks (no AI answer).';
      renderSources(bot, data, { open: true });
      return;
    }

    const res = await fetch('/api/ask', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, history }),
    });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let answerText = '';
    let failed = false;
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
        if (evt.type === 'text') {
          if (!answerText) loading.remove(); // first words arrived: hide the indicator
          answerText += evt.text;
          renderMarkdown(answer, answerText);
        }
        if (evt.type === 'sources') renderSources(bot, evt.sources, { ...evt, question });
        if (evt.type === 'error') {
          failed = true;
          loading.remove();
          const err = document.createElement('div');
          err.className = 'error';
          err.textContent = 'Error: ' + evt.error;
          bot.appendChild(err);
        }
      }
      bot.scrollIntoView({ block: 'end' });
    }
    loading.remove();
    if (!failed && !answerText) {
      // The stream ended without any answer or error (e.g. a dropped connection):
      // say so instead of leaving an empty bubble.
      const empty = document.createElement('div');
      empty.className = 'error';
      empty.textContent = 'No answer was received. Please try again.';
      bot.appendChild(empty);
    }
    if (!failed && answerText) {
      history.push({ question, answer: answerText });
      if (history.length > 3) history.shift();
    }
  } catch (err) {
    loading.remove();
    bot.classList.add('error');
    bot.textContent = 'Error: ' + err.message;
  } finally {
    setBusy(false);
  }
});
