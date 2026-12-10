// Talking to the server (with the password), the Documents list, "Ask about" and uploads.
// Plain script, loaded by index.html in this order: chat-store.js, render.js, sidebar.js,
// documents.js, app.js. They share top-level names, so each uses the others only inside functions.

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
