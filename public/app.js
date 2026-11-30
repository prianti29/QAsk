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

function renderSources(parent, sources) {
  const box = document.createElement('div');
  box.className = 'sources';
  box.textContent = 'Retrieved chunks:';
  for (const s of sources) {
    const d = document.createElement('details');
    const sum = document.createElement('summary');
    sum.textContent = `${s.id}  (similarity ${s.score.toFixed ? s.score.toFixed(3) : s.score})`;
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
      body: JSON.stringify({ question }),
    });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const answer = document.createElement('span');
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
        if (evt.type === 'text') answer.textContent += evt.text;
        if (evt.type === 'sources') renderSources(bot, evt.sources);
        if (evt.type === 'error') { answer.classList.add('error'); answer.textContent += 'Error: ' + evt.error; }
      }
      bot.scrollIntoView({ block: 'end' });
    }
  } catch (err) {
    bot.classList.add('error');
    bot.textContent = 'Error: ' + err.message;
  }
});
