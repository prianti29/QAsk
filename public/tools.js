// Chat export (Markdown, PDF), comparing two test runs and importing a Google Sheet.
// Plain script, loaded last by index.html: it uses the names the other scripts define
// (current, chats, scope, docs, api, post, addMessage, renderMarkdown, finishAnswer, …).

// ---- Export the open chat ---------------------------------------------------
const exportBox = document.getElementById('chat-export');

// Called by renderChatList (sidebar.js) whenever the open chat changes
function updateChatExport() {
  exportBox.hidden = !currentTurns().length;
}

function downloadText(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.getElementById('export-md').addEventListener('click', () => {
  if (!current) return;
  downloadText(ChatExport.chatToMarkdown(current), ChatExport.chatFileName(current, 'md'), 'text/markdown;charset=utf-8');
});

// PDF: the browser's print dialog ("Save as PDF"); style.css hides everything but the chat.
// The page title becomes the suggested file name.
document.getElementById('export-pdf').addEventListener('click', () => {
  if (!current) return;
  const title = document.title;
  document.title = ChatExport.chatFileName(current, 'pdf').replace(/\.pdf$/, '');
  window.addEventListener('afterprint', () => { document.title = title; }, { once: true });
  window.print();
});

// ---- Dialogs ----------------------------------------------------------------
// busyText: shown with a spinner on the main button while onSubmit runs. Until it ends the
// dialog can't be closed or changed, because the server finishes the work anyway.
function setupDialog(dialog, busyText, onSubmit) {
  const form = dialog.querySelector('form');
  const error = dialog.querySelector('.dialog-error');
  const ok = dialog.querySelector('.dialog-ok');
  const cancel = dialog.querySelector('.dialog-cancel');
  const okText = ok.textContent;
  let working = false;
  const setWorking = (value) => {
    working = value;
    for (const el of form.elements) el.disabled = value;
    ok.textContent = value ? busyText : okText;
    ok.classList.toggle('loading-btn', value);
    form.setAttribute('aria-busy', String(value));
  };
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (e) => { if (working) e.preventDefault(); }); // Escape
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (working) return;
    error.hidden = true;
    setWorking(true);
    try {
      await onSubmit();
      dialog.close();
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
    } finally {
      setWorking(false);
    }
  });
  return {
    open() {
      error.hidden = true;
      closeDrawer();
      dialog.showModal();
    },
  };
}

// ---- Compare two test runs ----------------------------------------------------
const compareBefore = document.getElementById('compare-before');
const compareAfter = document.getElementById('compare-after');
const TABLE_FILE = /\.(csv|tsv|xlsx|xlsm|xls|ods|json)$/i;

// Every sheet that can hold test cases: a CSV, or each tab of a workbook
function comparableSheets() {
  return docs.files.filter((f) => TABLE_FILE.test(f.name))
    .flatMap((f) => (f.sheets ? f.sheets.map((s) => s.source) : [f.name]));
}

const compareDialog = setupDialog(document.getElementById('compare-dialog'), 'Comparing…', async () => {
  const before = compareBefore.value;
  const after = compareAfter.value;
  if (before === after) throw new Error('Choose two different sheets.');
  const res = await post('/api/compare', { before, after });
  const data = await res.json().catch(() => ({ error: `Comparing failed (${res.status})` }));
  if (!res.ok) throw new Error(data.error);
  showComparison(before, after, data.markdown);
});

// The result goes into the chat like an answer (tables can be copied or downloaded), and is saved with it
function showComparison(before, after, markdown) {
  const turn = { question: `Compare runs: ${before} → ${after}`, mode: 'compare', text: markdown, scope: [...scope] };
  addMessage('user', turn.question);
  const bot = addMessage('bot');
  bot.classList.add('markdown');
  const answer = document.createElement('div');
  bot.appendChild(answer);
  renderMarkdown(answer, markdown);
  finishAnswer(bot, answer, markdown);
  recordTurn(turn);
}

document.getElementById('compare-btn').addEventListener('click', async () => {
  if (busy) return;
  await loadDocs();
  const sheets = comparableSheets();
  const options = sheets.map((s) => new Option(s, s));
  compareBefore.replaceChildren(...options.map((o) => o.cloneNode(true)));
  compareAfter.replaceChildren(...options);
  if (sheets.length > 1) compareAfter.selectedIndex = 1;
  if (sheets.length < 2) {
    showUploadStatus('Comparing needs two sheets with the same test cases: upload both runs first (e.g. login-run-1.csv and login-run-2.csv).', 'error');
    return;
  }
  compareDialog.open();
});

// ---- Import a Google Sheet ----------------------------------------------------
const sheetsUrl = document.getElementById('sheets-url');
const sheetsDialog = setupDialog(document.getElementById('sheets-dialog'), 'Importing…', async () => {
  showUploadStatus('Importing the Google Sheet…', 'busy');
  let data;
  try {
    const res = await post('/api/import/google-sheet', { url: sheetsUrl.value.trim() });
    data = await res.json().catch(() => ({ error: `Import failed (${res.status})` }));
    if (!res.ok) throw new Error(data.error);
  } catch (err) {
    showUploadStatus('');
    throw err;
  }
  sheetsUrl.value = '';
  await loadDocs();
  setScope([data.name]);
  showUploadStatus(`Imported ${data.name} (${data.chunks} ${data.chunks === 1 ? 'chunk' : 'chunks'}). Answers now come from this file only; choose "All documents" in "Ask about" to use everything.`, 'ok');
  loadSheetExamples(data.name); // not awaited: the import is done, so the dialog can close
});

// Example questions about the imported sheet, for the buttons under the chat (the AI takes a while)
async function loadSheetExamples(name) {
  try {
    const res = await api(`/api/files/${encodeURIComponent(name)}/examples`, { method: 'POST' });
    const ex = await res.json();
    if (res.ok && ex.questions?.length && scope.includes(name)) renderExamples(ex.questions, ex.file);
  } catch { /* keep the old buttons */ }
}

document.getElementById('sheets-btn').addEventListener('click', () => {
  if (busy || uploading) return;
  sheetsDialog.open();
  sheetsUrl.focus();
});

updateChatExport();
