// End-to-end tests for chat export, comparing test runs and importing a Google Sheet.
// The AI answer is mocked; comparing uses the real server and index; Google is never called
// (the import is mocked, or refused by the server before any request).
import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';

const ANSWER = [
  'There are **2** failed test cases.',
  '',
  '| ID | Title |',
  '|---|---|',
  '| TC_LF_012 | Lockout after 5 attempts |',
  '| TC_LF_018 | Session timeout |',
].join('\n');

async function askMocked(page, question) {
  await page.route('**/api/ask', (route) => route.fulfill({
    status: 200,
    contentType: 'application/x-ndjson',
    body: [
      { type: 'text', text: ANSWER },
      { type: 'sources', sources: [{ id: 'opencart-login.csv#TC_LF_012', source: 'opencart-login.csv', text: 'x' }] },
    ].map((e) => JSON.stringify(e)).join('\n') + '\n',
  }));
  await page.getByPlaceholder('Ask about your QA docs...').fill(question);
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(page.locator('.msg.bot table')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test.describe('export a chat', () => {
  test('the Export buttons appear once the chat has a question', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Export .md' })).toBeHidden();
    await askMocked(page, 'which login tests failed?');
    await expect(page.getByRole('button', { name: 'Export .md' })).toBeVisible();
    // A new, empty chat has nothing to export
    await page.getByRole('button', { name: 'New chat' }).click();
    await expect(page.getByRole('button', { name: 'Export .md' })).toBeHidden();
  });

  test('downloads the chat as Markdown with questions, answers and sources', async ({ page }) => {
    await askMocked(page, 'which login tests failed?');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export .md' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^qask-chat-which-login-tests-failed-\d{4}-\d{2}-\d{2}\.md$/);
    const text = await fs.readFile(await file.path(), 'utf8');
    expect(text).toContain('# QAsk chat: which login tests failed?');
    expect(text).toContain('## 1. which login tests failed?');
    expect(text).toContain('| TC_LF_012 | Lockout after 5 attempts |');
    expect(text).toContain('*Sources (1):* `opencart-login.csv#TC_LF_012`');
  });

  test('Export PDF opens the print dialog with the chat as the file name', async ({ page }) => {
    await page.evaluate(() => { window.print = () => { window.printedAs = document.title; }; });
    await askMocked(page, 'which login tests failed?');
    await page.getByRole('button', { name: 'Export PDF' }).click();
    expect(await page.evaluate(() => window.printedAs)).toMatch(/^qask-chat-which-login-tests-failed-/);
  });

  test('printing shows only the chat', async ({ page }) => {
    await askMocked(page, 'which login tests failed?');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.msg.bot table')).toBeVisible();
    for (const hidden of ['#sidebar', '#ask-form', '#examples', '#chat-export', '.table-tools']) {
      await expect(page.locator(hidden).first()).toBeHidden();
    }
  });
});

test.describe('compare test runs', () => {
  test('compares two real sheets and puts the result in the chat', async ({ page }) => {
    await page.getByRole('button', { name: 'Compare test runs' }).click();
    const dialog = page.getByRole('dialog', { name: 'Compare test runs' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Earlier run').selectOption('opencart-login.csv');
    await dialog.getByLabel('Later run').selectOption('opencart-logout.csv');
    await dialog.getByRole('button', { name: 'Compare' }).click();
    await expect(dialog).toBeHidden();

    await expect(page.locator('.msg.user').last()).toHaveText('Compare runs: opencart-login.csv → opencart-logout.csv');
    const bot = page.locator('.msg.bot').last();
    await expect(bot).toContainText('Comparing opencart-login.csv (earlier run) with opencart-logout.csv (later run)');
    await expect(bot).toContainText('No test case IDs match');
    // Saved with the chat, like an answer
    await page.reload();
    await expect(page.locator('.msg.user').last()).toHaveText('Compare runs: opencart-login.csv → opencart-logout.csv');
  });

  test('shows newly failed test cases in a table that can be downloaded', async ({ page }) => {
    await page.route('**/api/compare', (route) => route.fulfill({ json: { markdown: [
      '**Comparing run-1.csv (earlier run) with run-2.csv (later run)**, by the Result column.',
      '', '### Newly failed (1)', '', '| ID | Title | Result before | Result after |', '|---|---|---|---|',
      '| TC_LF_001 | Valid login | Pass | Fail |',
    ].join('\n') } }));
    await page.getByRole('button', { name: 'Compare test runs' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Compare' }).click();
    const bot = page.locator('.msg.bot').last();
    await expect(bot.getByRole('heading', { name: 'Newly failed (1)' })).toBeVisible();
    await expect(bot.getByRole('cell', { name: 'TC_LF_001' })).toBeVisible();
    await expect(bot.getByRole('button', { name: 'Download Excel' })).toBeVisible();
  });

  test('says why a sheet can\'t be compared, in the dialog', async ({ page }) => {
    await page.getByRole('button', { name: 'Compare test runs' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Earlier run').selectOption('opencart-login.csv');
    await dialog.getByLabel('Later run').selectOption('opencart-login.csv');
    await dialog.getByRole('button', { name: 'Compare' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Choose two different sheets.');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
  });
});

test.describe('import a Google Sheet', () => {
  test('imports a shared sheet by its link and asks about it', async ({ page }) => {
    let files = [{ name: 'opencart-login.csv', chunks: 23, builtIn: false }];
    let sent;
    await page.route('**/api/import/google-sheet', async (route) => {
      sent = route.request().postDataJSON();
      files = [...files, { name: 'Regression run.xlsx', chunks: 40, builtIn: false }];
      await route.fulfill({ json: { name: 'Regression run.xlsx', chunks: 40, sources: ['Regression run.xlsx'] } });
    });
    await page.route('**/api/files**', (route) => (route.request().url().endsWith('/examples')
      ? route.fulfill({ json: { file: 'Regression run.xlsx', questions: ['Which regression tests failed?'] } })
      : route.fulfill({ json: { files, supported: ['.csv', '.xlsx'], maxBytes: 4 * 1024 * 1024 } })));
    await page.goto('/');

    await page.getByRole('button', { name: 'Import a Google Sheet' }).click();
    const dialog = page.getByRole('dialog', { name: 'Import a Google Sheet' });
    const link = 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit';
    await dialog.getByLabel('Link').fill(link);
    await dialog.getByRole('button', { name: 'Import' }).click();
    await expect(dialog).toBeHidden();
    expect(sent).toEqual({ url: link });
    await expect(page.locator('#upload-status')).toHaveText(/Imported Regression run\.xlsx \(40 chunks\)/);
    await expect(page.getByLabel('Ask about')).toHaveValue('Regression run.xlsx');
    await expect(page.getByRole('button', { name: 'Which regression tests failed?' })).toBeVisible();
  });

  test('shows the server\'s message for a link that is not a Google Sheet', async ({ page }) => {
    await page.getByRole('button', { name: 'Import a Google Sheet' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Link').fill('https://example.com/my-sheet');
    await dialog.getByRole('button', { name: 'Import' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Paste the link of a Google Sheet');
    await expect(dialog).toBeVisible();
  });
});
