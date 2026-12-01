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

// Used if the server can't send examples (e.g. it is an older version without /api/examples)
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

// Render Claude's Markdown (tables, lists, bold) as HTML. DOMPurify strips anything
// unsafe, because the text comes from an AI and from your documents.
function renderMarkdown(el, text) {
  if (window.marked && window.DOMPurify) {
    el.innerHTML = DOMPurify.sanitize(marked.parse(text));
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

function renderSources(parent, sources, info = {}) {
  const box = document.createElement('div');
  box.className = 'sources';
  const notes = [];
  if (info.searchQuery && info.searchQuery !== info.question) notes.push(`Searched for: "${info.searchQuery}"`);
  if (info.listOf) notes.push(`Sent all ${info.listOf.sent} of ${info.listOf.total} rows of ${info.listOf.source}`);
  box.textContent = (notes.length ? notes.join(' · ') + ' — ' : '') + `Retrieved chunks (${sources.length}):`;
  for (const s of sources) {
    const d = document.createElement('details');
    const sum = document.createElement('summary');
    sum.textContent = s.similarity == null
      ? `${s.id}  (full list)`
      : `${s.id}  (meaning ${Number(s.similarity).toFixed(3)} · keywords ${Number(s.keyword).toFixed(2)})`;
    const pre = document.createElement('pre');
    pre.textContent = s.text;
    d.append(sum, pre);
    box.appendChild(d);
  }
  parent.appendChild(box);
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const question = input.value.trim();
  if (!question) return;
  input.value = '';
  addMessage('user', question);
  const bot = addMessage('bot', searchOnly.checked ? 'Searching...' : '');

  try {
    if (searchOnly.checked) {
      const res = await fetch('/api/search', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      bot.textContent = 'Search-only mode: these are the closest chunks (no AI answer).';
      renderSources(bot, data);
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
        if (evt.type === 'text') { answerText += evt.text; renderMarkdown(answer, answerText); }
        if (evt.type === 'sources') renderSources(bot, evt.sources, { ...evt, question });
        if (evt.type === 'error') {
          failed = true;
          const err = document.createElement('div');
          err.className = 'error';
          err.textContent = 'Error: ' + evt.error;
          bot.appendChild(err);
        }
      }
      bot.scrollIntoView({ block: 'end' });
    }
    if (!failed && answerText) {
      history.push({ question, answer: answerText });
      if (history.length > 3) history.shift();
    }
  } catch (err) {
    bot.classList.add('error');
    bot.textContent = 'Error: ' + err.message;
  }
});
