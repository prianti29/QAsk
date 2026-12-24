// End-to-end tests for the chat page.
// The server and search are real; the AI answer (/api/ask) is mocked with
// page.route(), so these tests are free, need no API key and always behave the same.
import { test, expect } from '@playwright/test';

// Build the NDJSON stream /api/ask sends: status updates, text pieces, then sources.
function askStream({ statuses = [], text = '', sources = [], listOf = null, searchQuery, error } = {}) {
  const events = [
    ...statuses.map((status) => ({ type: 'status', status })),
    ...text.match(/[\s\S]{1,40}/g)?.map((t) => ({ type: 'text', text: t })) ?? [],
    error ? { type: 'error', error } : { type: 'sources', sources, listOf, searchQuery },
  ];
  return events.map((e) => JSON.stringify(e)).join('\n') + '\n';
}

const FAILED_TABLE = [
  'There are **2** failed test cases.',
  '',
  '| ID | Title | Actual Result |',
  '|---|---|---|',
  '| TC_LF_012 | Lockout after 5 attempts | No lockout message [opencart-login.csv#TC_LF_012] |',
  '| TC_LF_018 | Session timeout | Still logged in [TC_LF_018](opencart-login.csv#TC_LF_018) |',
].join('\n');

const SOURCES = [
  { id: 'opencart-login.csv#TC_LF_012', source: 'opencart-login.csv', similarity: null, keyword: null, text: 'Test Case ID: TC_LF_012\nResult: Fail' },
  { id: 'opencart-login.csv#TC_LF_018', source: 'opencart-login.csv', similarity: null, keyword: null, text: 'Test Case ID: TC_LF_018\nResult: Fail' },
];

async function mockAsk(page, body, { delayMs = 0, onRequest } = {}) {
  await page.route('**/api/ask', async (route) => {
    onRequest?.(route.request().postDataJSON());
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    await route.fulfill({ status: 200, contentType: 'application/x-ndjson', body });
  });
}

async function askQuestion(page, question) {
  await page.getByPlaceholder('Ask about your QA docs...').fill(question);
  await page.getByRole('button', { name: 'Ask' }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('page loads with a title, an input and 4 example questions', async ({ page }) => {
  await expect(page).toHaveTitle('QAsk');
  await expect(page.getByPlaceholder('Ask about your QA docs...')).toBeVisible();
  await expect(page.locator('#examples button')).toHaveCount(4);
});

// Not mocked: the server answers this in code, with no AI call. It used to reach the AI,
// which replied "Please provide a clear question or request about the documents".
for (const question of ['1.5 test case', '1.5 test csae', 'Give me 1.5 number test cases']) {
  test(`"${question}" in a file without that number says it was not found`, async ({ page }) => {
    await page.route('**/api/ask', (route) => {
      const body = route.request().postDataJSON();
      return route.continue({ postData: JSON.stringify({ ...body, files: ['opencart-logout.csv'] }) });
    });
    await askQuestion(page, question);

    const answer = page.locator('.msg.bot').last();
    await expect(answer).toContainText('1.5 was not found in opencart-logout.csv');
    await expect(answer).toContainText('IDs from TC_LG_001 to TC_LG_011');
    await expect(answer).not.toContainText('Please provide a clear question');
  });
}

test('shows a loading indicator and disables Ask while waiting', async ({ page }) => {
  await mockAsk(page, askStream({ text: FAILED_TABLE, sources: SOURCES }), { delayMs: 1500 });
  await askQuestion(page, 'which high priority login test cases failed?');

  const loading = page.locator('.msg.bot .loading');
  await expect(loading).toBeVisible();
  await expect(loading).toContainText('Searching your documents');
  await expect(loading.locator('.doc-search svg')).toBeVisible();
  await expect(page.locator('.msg.bot.thinking')).toHaveCount(1); // no bubble while thinking
  await expect(page.getByRole('button', { name: 'Ask' })).toBeDisabled();

  // When the answer arrives the indicator goes away and the form is usable again
  await expect(page.locator('.msg.bot table')).toBeVisible();
  await expect(loading).toHaveCount(0);
  await expect(page.locator('.msg.bot.thinking')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ask' })).toBeEnabled();
  await expect(page.getByPlaceholder('Ask about your QA docs...')).toBeFocused();
});

test('renders the answer table from Markdown', async ({ page }) => {
  await mockAsk(page, askStream({ text: FAILED_TABLE, sources: SOURCES }));
  await askQuestion(page, 'which high priority login test cases failed?');

  const table = page.locator('.msg.bot table');
  await expect(table.locator('th')).toHaveText(['ID', 'Title', 'Actual Result']);
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await expect(table.locator('tbody tr').first().locator('td').first()).toHaveText('TC_LF_012');
  await expect(page.locator('.msg.bot strong')).toHaveText('2'); // **2** became bold
});

test('repairs a table the AI wrote on one line, with a cell over two lines', async ({ page }) => {
  const squashed = 'Medium priority:\n\n| ID | Title | Actual Result | | :x | :--- | :--- | '
    + '| TC_RF_002 | Confirmation email | 1. No email\n2. Spam checked | | TC_RF_011 | Invalid phone | As expected |';
  await mockAsk(page, askStream({ text: squashed, sources: SOURCES }));
  await askQuestion(page, 'give me medium priority test cases');
  const rows = page.locator('.msg.bot table tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('td').nth(2)).toContainText('2. Spam checked');
  await expect(rows.nth(1).locator('td').first()).toHaveText('TC_RF_011');
});

test('copies an answer table and downloads it as CSV or Excel', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await mockAsk(page, askStream({ text: FAILED_TABLE, sources: SOURCES }));
  await askQuestion(page, 'which login tests failed?');

  const copy = page.locator('.table-tools button').first(); // its name changes to "Copied ✓"
  await expect(page.locator('.table-tools button')).toHaveText(['Copy table', 'Download Excel', 'Download CSV']);
  await copy.click();
  await expect(copy).toHaveText('Copied ✓');
  const pasted = await page.evaluate(() => navigator.clipboard.readText());
  expect(pasted.split('\r\n')).toEqual([
    'ID\tTitle\tActual Result',
    'TC_LF_012\tLockout after 5 attempts\tNo lockout message [opencart-login.csv#TC_LF_012]',
    'TC_LF_018\tSession timeout\tStill logged in TC_LF_018',
  ]);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download CSV' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^answer-table-\d{4}-\d{2}-\d{2}-\d{4}\.csv$/);
  const csv = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  expect(csv.startsWith('﻿ID,Title,Actual Result\r\n')).toBe(true);
  expect(csv).toContain('TC_LF_018,Session timeout,Still logged in TC_LF_018');

  const [xlsx] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download Excel' }).click(),
  ]);
  expect(xlsx.suggestedFilename()).toMatch(/^answer-table-\d{4}-\d{2}-\d{2}-\d{4}\.xlsx$/);
  const bytes = Buffer.concat(await (await xlsx.createReadStream()).toArray());
  expect(bytes.subarray(0, 2).toString()).toBe('PK'); // a zip, as .xlsx files are
  expect(bytes.toString('utf8')).toContain('<t xml:space="preserve">Lockout after 5 attempts</t>');
});

test('copies a whole answer as text that keeps headings, numbers and bullets', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const steps = [
    'Two test cases cover this:',
    '',
    '### 1. From [opencart-logout.csv#TC_LG_003]',
    '',
    '**Test Steps:**',
    '',
    '1. Close the Browser without Logging out',
    '2. Open the Browser and navigate the application',
    '',
    '---',
    '',
    '**Pre-requisites:**',
    '',
    '- Open the Application URL (https://demo.opencart.com) in any supported Browser',
  ].join('\n');
  await mockAsk(page, askStream({ text: steps, sources: SOURCES }));
  await askQuestion(page, 'What steps verify a session stays active after closing the browser?');

  const copy = page.locator('.answer-tools button');
  await expect(copy).toHaveText('Copy answer');
  await copy.click();
  await expect(copy).toHaveText('Copied ✓');
  const pasted = await page.evaluate(() => navigator.clipboard.readText());
  expect(pasted.replace(/\r\n/g, '\n')).toBe([ // the Windows clipboard turns \n into \r\n
    'Two test cases cover this:',
    '',
    '1. From [opencart-logout.csv#TC_LG_003]',
    '',
    'Test Steps:',
    '',
    '1. Close the Browser without Logging out',
    '2. Open the Browser and navigate the application',
    '',
    '---',
    '',
    'Pre-requisites:',
    '',
    '• Open the Application URL (https://demo.opencart.com) in any supported Browser',
  ].join('\n'));
});

test('an answer without a table gets only Copy answer', async ({ page }) => {
  await mockAsk(page, askStream({ text: 'The session times out after **15 minutes**.', sources: SOURCES }));
  await askQuestion(page, 'what is the session timeout?');
  await expect(page.locator('.msg.bot strong')).toHaveText('15 minutes');
  await expect(page.locator('.answer-tools button')).toHaveText('Copy answer');
  await expect(page.locator('.table-tools')).toHaveCount(0);
});

test('an answer with a table gets only the table buttons', async ({ page }) => {
  await mockAsk(page, askStream({ text: FAILED_TABLE, sources: SOURCES }));
  await askQuestion(page, 'which login tests failed?');
  await expect(page.locator('.table-tools button')).toHaveText(['Copy table', 'Download Excel', 'Download CSV']);
  await expect(page.locator('.answer-tools')).toHaveCount(0);
});

test('citations stay as text and never become links that leave the page', async ({ page }) => {
  await mockAsk(page, askStream({ text: FAILED_TABLE, sources: SOURCES }));
  await askQuestion(page, 'which login tests failed?');

  await expect(page.locator('.msg.bot table')).toContainText('[opencart-login.csv#TC_LF_012]');
  await expect(page.locator('.msg.bot table')).toContainText('TC_LF_018');
  await expect(page.locator('.msg.bot table a')).toHaveCount(0);
});

test('lists the retrieved chunks and the filter that was used', async ({ page }) => {
  const listOf = { source: 'opencart-login.csv', total: 23, matched: 2, sent: 2, extras: 0, filters: 'Result = Fail and Priority = High' };
  await mockAsk(page, askStream({ text: FAILED_TABLE, sources: SOURCES, listOf }));
  await askQuestion(page, 'which high priority login test cases failed?');

  const sources = page.locator('.msg.bot .sources');
  await expect(sources).toContainText('Filtered by Result = Fail and Priority = High: 2 of 23 rows');
  // Collapsed to one line: "Sources: 2 from opencart-login.csv"
  const list = sources.locator('details.sources-list');
  await expect(list.locator('> summary')).toHaveText('Sources: 2 from opencart-login.csv');
  await expect(list).not.toHaveAttribute('open');
  await expect(list.locator('.chunk').first()).toBeHidden();
  // One click shows the chunk names, another shows a chunk's text
  await list.locator('> summary').click();
  await expect(list.locator('.chunk')).toHaveCount(2);
  await expect(list.locator('.chunk').first()).toBeVisible();
  await list.locator('.chunk summary').first().click();
  await expect(list.locator('.chunk pre').first()).toContainText('Result: Fail');
});

test('a long source list stays one line until opened', async ({ page }) => {
  const many = Array.from({ length: 61 }, (_, i) => ({
    id: `opencart-${i < 23 ? 'login' : 'register'}.csv#TC_${i}`, source: `opencart-${i < 23 ? 'login' : 'register'}.csv`,
    similarity: null, keyword: null, text: `row ${i}`,
  }));
  await mockAsk(page, askStream({ text: 'All 61 test cases …', sources: many }));
  await askQuestion(page, 'give all test cases');

  const list = page.locator('.msg.bot details.sources-list');
  await expect(list.locator('> summary')).toHaveText('Sources: 61 from 2 files (opencart-login.csv 23, opencart-register.csv 38)');
  await expect(page.locator('.msg.bot .chunk').first()).toBeHidden();
});

test('shows live status updates before the answer starts', async ({ page }) => {
  // Stream the mocked answer line by line (like the real server), so each status
  // is on screen long enough to check.
  const lines = askStream({
    statuses: ['Searching your documents…', 'Found 8 of 61 rows with Result = Fail…'],
    text: FAILED_TABLE,
    sources: SOURCES,
  }).trim().split('\n');
  await page.evaluate((lines) => {
    const realFetch = window.fetch;
    window.fetch = async (url, opts) => {
      if (!String(url).includes('/api/ask')) return realFetch(url, opts);
      const enc = new TextEncoder();
      const body = new ReadableStream({
        async start(controller) {
          for (const [i, line] of lines.entries()) {
            controller.enqueue(enc.encode(line + '\n'));
            await new Promise((r) => setTimeout(r, i < 2 ? 700 : 20)); // pause after each status
          }
          controller.close();
        },
      });
      return new Response(body, { headers: { 'Content-Type': 'application/x-ndjson' } });
    };
  }, lines);

  await askQuestion(page, 'give me failed test cases from all the sheets');
  const loading = page.locator('.msg.bot .loading');
  await expect(loading).toContainText('Searching your documents');
  await expect(loading).toContainText('Found 8 of 61 rows with Result = Fail');
  await expect(page.locator('.msg.bot table')).toBeVisible();
  await expect(loading).toHaveCount(0);
});

test('says so when the stream ends without any answer', async ({ page }) => {
  await mockAsk(page, askStream({ statuses: ['Searching your documents…'] }).split('\n')[0] + '\n');
  await askQuestion(page, 'which tests failed?');

  await expect(page.locator('.msg.bot .error')).toHaveText('No answer was received. Please try again.');
  await expect(page.locator('.msg.bot .loading')).toHaveCount(0);
});

test('sends the previous turn as history for a follow-up question', async ({ page }) => {
  const bodies = [];
  await mockAsk(page, askStream({ text: FAILED_TABLE, sources: SOURCES }), { onRequest: (b) => bodies.push(b) });

  await askQuestion(page, 'give me failed login test cases');
  await expect(page.locator('.msg.bot table')).toBeVisible();
  await askQuestion(page, 'I say from all the sheets');
  await expect(page.locator('.msg.bot table')).toHaveCount(2);

  expect(bodies[0].history).toEqual([]);
  expect(bodies[1].history).toHaveLength(1);
  expect(bodies[1].history[0].question).toBe('give me failed login test cases');
  expect(bodies[1].history[0].answer).toContain('TC_LF_012');
});

test('drops the half-written answer when the AI was busy and starts again', async ({ page }) => {
  const body = [
    { type: 'text', text: '| ID | Title |\n|---|---|\n| TC_LF_001 [opencart-login.csv#TC_' },
    { type: 'restart', status: 'Gemini is busy, trying again…' },
    { type: 'text', text: 'There are **2** failed test cases.' },
    { type: 'sources', sources: SOURCES, listOf: null },
  ].map((e) => JSON.stringify(e)).join('\n') + '\n';
  await mockAsk(page, body);
  await askQuestion(page, 'give all positive test cases');

  const bot = page.locator('.msg.bot');
  await expect(bot.locator('strong')).toHaveText('2');
  await expect(bot).not.toContainText('TC_LF_001');
  await expect(bot.locator('table')).toHaveCount(0);
  await expect(bot.locator('.loading')).toHaveCount(0);
});

test('shows a server error instead of an empty bubble', async ({ page }) => {
  await mockAsk(page, askStream({ error: 'Could not resolve authentication method' }));
  await askQuestion(page, 'which tests failed?');

  await expect(page.locator('.msg.bot .error')).toContainText('Error: Could not resolve authentication method');
  await expect(page.locator('.msg.bot .loading')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ask' })).toBeEnabled();
});

test('strips unsafe HTML from answers (XSS protection)', async ({ page }) => {
  const evil = 'Result: <img src="x" onerror="window.__hacked = true"> <script>window.__hacked = true</script> done';
  await mockAsk(page, askStream({ text: evil, sources: [] }));
  await askQuestion(page, 'anything');

  await expect(page.locator('.msg.bot')).toContainText('done');
  await expect(page.locator('.msg.bot script')).toHaveCount(0);
  await expect(page.locator('.msg.bot img[onerror]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__hacked)).toBeUndefined();
});

test('search-only mode uses the real index and needs no API key', async ({ page }) => {
  await page.getByLabel('Search only (no AI)').check();
  await askQuestion(page, 'account blocked after too many wrong password attempts');

  const bot = page.locator('.msg.bot');
  await expect(bot).toContainText('Search-only mode', { timeout: 45_000 });
  // Search-only mode exists to show the chunks, so the list is already open
  await expect(bot.locator('.chunk summary').first()).toBeVisible();
  await expect(bot.locator('.chunk summary').first()).toContainText('opencart-login.csv#TC_LF_012');
});

test('keeps the conversation after a reload, and follow-ups still have history', async ({ page }) => {
  const bodies = [];
  await mockAsk(page, askStream({ text: FAILED_TABLE, sources: SOURCES }), { onRequest: (b) => bodies.push(b) });
  await askQuestion(page, 'which login tests failed?');
  await expect(page.locator('.msg.bot table')).toBeVisible();

  await page.reload();
  await expect(page.locator('.msg.user')).toHaveText('which login tests failed?');
  await expect(page.locator('.msg.bot table tbody tr')).toHaveCount(2);
  await expect(page.locator('.table-tools button')).toHaveText(['Copy table', 'Download Excel', 'Download CSV']);
  await expect(page.locator('.msg.bot details.sources-list > summary')).toHaveText('Sources: 2 from opencart-login.csv');
  await expect(page.locator('.msg.bot .loading')).toHaveCount(0);

  await askQuestion(page, 'and from all the sheets?');
  await expect(page.locator('.msg.bot table')).toHaveCount(2);
  expect(bodies[1].history).toHaveLength(1);
  expect(bodies[1].history[0].question).toBe('which login tests failed?');
});

test('keeps server errors after a reload too', async ({ page }) => {
  await mockAsk(page, askStream({ error: 'Rate limit reached' }));
  await askQuestion(page, 'which tests failed?');
  await expect(page.locator('.msg.bot .error')).toHaveText('Error: Rate limit reached');
  await page.reload();
  await expect(page.locator('.msg.bot .error')).toHaveText('Error: Rate limit reached');
  await expect(page.locator('.answer-tools, .table-tools')).toHaveCount(0);
});

test('New chat starts an empty conversation, also after a reload', async ({ page }) => {
  const bodies = [];
  await mockAsk(page, askStream({ text: FAILED_TABLE, sources: SOURCES }), { onRequest: (b) => bodies.push(b) });
  const newChat = page.getByRole('button', { name: 'New chat' });

  await askQuestion(page, 'which login tests failed?');
  await expect(page.locator('.msg.bot table')).toBeVisible();
  await newChat.click();
  await expect(page.locator('#chat .msg')).toHaveCount(0);
  await expect(page.getByPlaceholder('Ask about your QA docs...')).toBeFocused();

  await page.reload();
  await expect(page.locator('#examples button')).toHaveCount(4);
  await expect(page.locator('#chat .msg')).toHaveCount(0);

  await askQuestion(page, 'which tests failed?');
  await expect(page.locator('.msg.bot table')).toBeVisible();
  expect(bodies[1].history).toEqual([]); // the old conversation isn't sent as history
});

test('New chat keeps the old chat in the sidebar, and it can be opened again', async ({ page }) => {
  const bodies = [];
  await mockAsk(page, askStream({ text: FAILED_TABLE, sources: SOURCES }), { onRequest: (b) => bodies.push(b) });
  await expect(page.locator('.chat-empty')).toHaveText('Your chats will appear here.');

  await askQuestion(page, 'which login tests failed?');
  await expect(page.locator('.msg.bot table')).toBeVisible();
  await page.getByRole('button', { name: 'New chat' }).click();
  await askQuestion(page, 'what is the session timeout?');
  await expect(page.locator('.msg.bot table')).toBeVisible();

  // Newest first under "Today", the open chat marked
  const list = page.locator('#chat-list');
  await expect(list.locator('.chat-group')).toHaveText(['Today']);
  await expect(list.locator('.chat-open')).toHaveText(['what is the session timeout?', 'which login tests failed?']);
  await expect(list.locator('.chat-item').first()).toHaveClass(/current/);
  await expect(list.locator('[aria-current="page"]')).toHaveText('what is the session timeout?');

  // Open the first chat: its answer comes back, and follow-ups use its history
  await list.getByRole('button', { name: 'which login tests failed?' }).click();
  await expect(page.locator('.msg.user')).toHaveText(['which login tests failed?']);
  await expect(page.locator('.table-tools')).toHaveCount(1);
  await askQuestion(page, 'and from all the sheets?');
  await expect(page.locator('.msg.bot table')).toHaveCount(2);
  expect(bodies.at(-1).history.map((h) => h.question)).toEqual(['which login tests failed?']);

  // After a reload the same chat is open, now at the top because it was used last
  await page.reload();
  await expect(page.locator('.msg.user')).toHaveText(['which login tests failed?', 'and from all the sheets?']);
  await expect(list.locator('.chat-open')).toHaveText(['which login tests failed?', 'what is the session timeout?']);
});

test('deletes a chat from the sidebar only after confirming', async ({ page }) => {
  await mockAsk(page, askStream({ text: FAILED_TABLE, sources: SOURCES }));
  await askQuestion(page, 'which login tests failed?');
  await expect(page.locator('.msg.bot table')).toBeVisible();
  await page.getByRole('button', { name: 'New chat' }).click();
  await askQuestion(page, 'what is the session timeout?');
  await expect(page.locator('.msg.bot table')).toBeVisible();
  const list = page.locator('#chat-list');
  const deleteFirst = list.getByRole('button', { name: 'Delete chat: which login tests failed?' });

  // Cancel (and Escape) keep it
  await list.locator('.chat-item').nth(1).hover();
  await deleteFirst.click();
  await expect(list.locator('.chat-confirm-text')).toHaveText('Delete this chat?');
  await list.getByRole('button', { name: 'Cancel' }).click();
  await expect(list.locator('.chat-open')).toHaveCount(2);
  await list.locator('.chat-item').nth(1).hover();
  await deleteFirst.click();
  await page.keyboard.press('Escape');
  await expect(list.locator('.chat-open')).toHaveCount(2);

  // Delete removes it; the open chat is untouched
  await list.locator('.chat-item').nth(1).hover();
  await deleteFirst.click();
  await list.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(list.locator('.chat-open')).toHaveText(['what is the session timeout?']);
  await expect(page.locator('.msg.user')).toHaveText(['what is the session timeout?']);

  // Deleting the open chat leaves an empty new chat
  await list.getByRole('button', { name: 'Delete chat: what is the session timeout?' }).click();
  await list.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('#chat .msg')).toHaveCount(0);
  await expect(page.locator('.chat-empty')).toBeVisible();
  await page.reload();
  await expect(page.locator('#chat .msg')).toHaveCount(0);
  await expect(page.locator('.chat-empty')).toBeVisible();
});

test('the sidebar can be closed and stays closed after a reload', async ({ page }) => {
  await expect(page.locator('#sidebar')).toBeVisible();
  await expect(page.locator('#sidebar-open')).toBeHidden();
  await page.getByRole('button', { name: 'Close sidebar' }).click();
  await expect(page.locator('#sidebar')).toBeHidden();
  await page.reload();
  await expect(page.locator('#sidebar')).toBeHidden();
  await page.getByRole('button', { name: 'Open sidebar' }).click();
  await expect(page.locator('#sidebar')).toBeVisible();
});

test('on a phone the sidebar is a drawer that closes after picking a chat', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await mockAsk(page, askStream({ text: FAILED_TABLE, sources: SOURCES }));
  await askQuestion(page, 'which login tests failed?');
  await expect(page.locator('.msg.bot table')).toBeVisible();
  await expect(page.locator('#sidebar')).toBeHidden();

  await page.getByRole('button', { name: 'Open sidebar' }).click();
  await expect(page.locator('#sidebar')).toBeVisible();
  await page.getByRole('button', { name: 'New chat' }).click();
  await expect(page.locator('#sidebar')).toBeHidden();
  await expect(page.locator('#chat .msg')).toHaveCount(0);

  await page.getByRole('button', { name: 'Open sidebar' }).click();
  await page.locator('#chat-list').getByRole('button', { name: 'which login tests failed?' }).click();
  await expect(page.locator('#sidebar')).toBeHidden();
  await expect(page.locator('.msg.user')).toHaveText('which login tests failed?');

  // Tapping outside closes it too
  await page.getByRole('button', { name: 'Open sidebar' }).click();
  await page.locator('#scrim').click({ position: { x: 360, y: 300 } });
  await expect(page.locator('#sidebar')).toBeHidden();
});

test('a conversation saved before the chat list becomes the first chat', async ({ page }) => {
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('testdocs-gpt.chat.v1', JSON.stringify([
      { question: 'old question', mode: 'ask', text: 'The old **answer**.', sources: { sources: [] } },
    ]));
  });
  await page.reload();
  await expect(page.locator('.msg.user')).toHaveText('old question');
  await expect(page.locator('.msg.bot strong')).toHaveText('answer');
  await expect(page.locator('#chat-list .chat-open')).toHaveText(['old question']);
  expect(await page.evaluate(() => localStorage.getItem('testdocs-gpt.chat.v1'))).toBeNull();
});

test('lists the indexed documents in the sidebar', async ({ page }) => {
  await page.goto('/');
  const docs = page.getByRole('region', { name: /Documents/ });
  await expect(docs.getByText('opencart-login.csv')).toBeVisible();
  await expect(docs.getByRole('heading')).toHaveText(/Documents \(\d+\)/);
});

test('uploads files from the paperclip, then deletes one after confirming', async ({ page }) => {
  // Mocked, so the test never changes docs/
  let files = [{ name: 'opencart-login.csv', chunks: 23, builtIn: false }];
  const uploaded = [];
  await page.route('**/api/files**', async (route) => {
    const req = route.request();
    if (req.url().endsWith('/examples')) {
      return route.fulfill({ json: { file: 'Payment tests.csv', questions: ['What does PAY-1 check?'], byAI: true } });
    }
    if (req.method() === 'GET') {
      return route.fulfill({ json: { files, supported: ['.csv', '.xlsx', '.docx'], maxBytes: 4 * 1024 * 1024 } });
    }
    if (req.method() === 'POST') {
      const name = decodeURIComponent(req.headers()['x-file-name']);
      uploaded.push({ name, body: req.postData() });
      files = [...files, { name, chunks: 2, builtIn: false }];
      return route.fulfill({ json: { name, chunks: 2, sources: [name] } });
    }
    files = files.filter((f) => !req.url().endsWith(encodeURIComponent('Payment tests.csv')) || f.name !== 'Payment tests.csv');
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/');

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Upload documents' }).last().click();
  await (await chooser).setFiles([
    { name: 'Payment tests.csv', mimeType: 'text/csv', buffer: Buffer.from('ID,Title\nPAY-1,Pay by card\nPAY-2,Refund') },
    { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('png') },
  ]);

  await expect(page.getByRole('status')).toHaveText(/Added Payment tests\.csv \(2 chunks\)\..*photo\.png: this file type can't be read/);
  expect(uploaded).toEqual([{ name: 'Payment tests.csv', body: 'ID,Title\nPAY-1,Pay by card\nPAY-2,Refund' }]);
  const docs = page.getByRole('region', { name: /Documents/ });
  await expect(docs.getByText('Payment tests.csv')).toBeVisible();
  // Answers now come from the new file only
  await expect(page.getByLabel('Ask about')).toHaveValue('Payment tests.csv');
  // The example buttons now ask about the new file
  await expect(page.getByText('Try asking about Payment tests.csv:')).toBeVisible();
  await expect(page.getByRole('button', { name: 'What does PAY-1 check?' })).toBeVisible();

  await docs.getByText('Payment tests.csv').hover();
  await docs.getByRole('button', { name: 'Delete document: Payment tests.csv' }).click();
  await docs.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Deleted Payment tests.csv.');
  await expect(docs.getByText('Payment tests.csv')).toHaveCount(0);
});

test('"Ask about" limits a chat to one document, and each chat remembers its choice', async ({ page }) => {
  const sent = [];
  await mockAsk(page, askStream({ text: 'Answer.' }), { onRequest: (body) => sent.push(body.files) });
  await page.goto('/');
  const picker = page.getByLabel('Ask about');
  await expect(picker.locator('option', { hasText: 'opencart-login.csv' })).toHaveCount(1);

  await askQuestion(page, 'give me test cases');
  expect(sent.at(-1)).toEqual([]); // all documents

  await picker.selectOption('opencart-login.csv');
  await askQuestion(page, 'give me test cases');
  expect(sent.at(-1)).toEqual(['opencart-login.csv']);

  // A reload keeps the chat's choice; a new chat keeps the current one until changed
  await page.reload();
  await expect(picker).toHaveValue('opencart-login.csv');
  await page.getByRole('button', { name: 'New chat' }).click();
  await picker.selectOption('');
  await askQuestion(page, 'and now everything');
  expect(sent.at(-1)).toEqual([]);
  await page.locator('.chat-open').filter({ hasText: 'give me test cases' }).click();
  await expect(picker).toHaveValue('opencart-login.csv');
});

test('"Delete all" removes every chat after confirming', async ({ page }) => {
  await mockAsk(page, askStream({ text: 'Answer.' }));
  await page.goto('/');
  await askQuestion(page, 'first question');
  await expect(page.locator('.msg.bot')).toHaveCount(1);
  await page.getByRole('button', { name: 'New chat' }).click();
  await askQuestion(page, 'second question');
  await expect(page.locator('.chat-open')).toHaveCount(2);

  await page.getByRole('button', { name: 'Delete all' }).click();
  await expect(page.getByText('Delete all 2 chats?')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.chat-open')).toHaveCount(2);

  await page.getByRole('button', { name: 'Delete all' }).click();
  await page.locator('.chat-confirm-yes').click();
  await expect(page.locator('.chat-open')).toHaveCount(0);
  await expect(page.locator('#chat .msg')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Your chats will appear here.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete all' })).toBeHidden();
});

test('"Ask about" lists each sheet of a workbook like a file and can limit a chat to one', async ({ page }) => {
  await page.route('**/api/files', (route) => route.fulfill({ json: {
    files: [
      { name: 'opencart-login.csv', chunks: 23, builtIn: false },
      { name: 'plan.xlsx', chunks: 30, builtIn: false, sheets: [{ source: 'plan.xlsx › Login', rows: 10 }, { source: 'plan.xlsx › Products', rows: 20 }] },
    ],
    supported: ['.csv', '.xlsx'], maxBytes: 4 * 1024 * 1024,
  } }));
  const sent = [];
  await mockAsk(page, askStream({ text: 'Answer.' }), { onRequest: (body) => sent.push(body.files) });
  await page.goto('/');
  const picker = page.getByLabel('Ask about');
  await expect(picker.locator('option')).toHaveText(['All documents', 'opencart-login.csv', 'plan.xlsx (all 2 sheets)', 'plan.xlsx › Login', 'plan.xlsx › Products']);
  // The sidebar lists the sheets under the workbook too
  const docs = page.getByRole('region', { name: /Documents/ });
  await expect(docs.locator('.doc-sheet')).toHaveText(['Login', 'Products']);

  await picker.selectOption('plan.xlsx › Products');
  await expect(page.getByRole('button', { name: 'Give me all Products test cases' })).toBeVisible();
  await askQuestion(page, 'give me all test cases');
  expect(sent.at(-1)).toEqual(['plan.xlsx › Products']);
});

test('after switching "Ask about", follow-ups ignore questions about the other documents', async ({ page }) => {
  const sent = [];
  await mockAsk(page, askStream({ text: 'Answer.' }), { onRequest: (body) => sent.push(body) });
  await page.goto('/');
  const picker = page.getByLabel('Ask about');
  await picker.selectOption('opencart-register.csv');
  await askQuestion(page, 'give me positive test cases');
  await expect(page.locator('.msg.bot')).toHaveCount(1);

  await picker.selectOption('opencart-login.csv');
  await askQuestion(page, 'give me failed test cases');
  await expect(page.locator('.msg.bot')).toHaveCount(2);
  expect(sent[1].files).toEqual(['opencart-login.csv']);
  expect(sent[1].history).toEqual([]); // the register question isn't carried over

  await picker.selectOption('opencart-register.csv');
  await askQuestion(page, 'and the negative ones?');
  await expect(page.locator('.msg.bot')).toHaveCount(3);
  expect(sent[2].history.map((h) => h.question)).toEqual(['give me positive test cases']);
});
