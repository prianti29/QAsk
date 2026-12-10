// The saved chats: kept in this browser (localStorage), and the history sent with follow-ups.
// Plain script, loaded by index.html in this order: chat-store.js, render.js, sidebar.js,
// documents.js, app.js. They share top-level names, so each uses the others only inside functions.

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
