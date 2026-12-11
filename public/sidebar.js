// The sidebar: the Chats list (open, delete, delete all, new chat) and opening/closing it.
// Plain script, loaded by index.html in this order: chat-store.js, render.js, sidebar.js,
// documents.js, app.js. They share top-level names, so each uses the others only inside functions.

const newChatButton = document.getElementById('new-chat');
const chatList = document.getElementById('chat-list');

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
  if (typeof updateChatExport === 'function') updateChatExport(); // tools.js: the Export buttons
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
