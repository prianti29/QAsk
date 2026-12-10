// The chat page: example questions, sending a question and showing the streamed answer.
// Plain script, loaded by index.html in this order: chat-store.js, render.js, sidebar.js,
// documents.js, app.js. They share top-level names, so each uses the others only inside functions.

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

const askButton = form.querySelector('button[type="submit"]');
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
