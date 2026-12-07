// Takes the README screenshot (assets/screenshot.png): starts the app on port 3200,
// asks one real question and saves the page once the answer has finished.
// Needs `npm run ingest` and an API key in .env. Run: node scripts/screenshot.js
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const PORT = 3200;
const QUESTION = process.argv[2] || 'Which high priority login tests failed?';

const server = spawn(process.execPath, ['src/server.js'], {
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: 'inherit',
});

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}`)).ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Server did not start');
}

try {
  await waitForServer();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(`http://127.0.0.1:${PORT}`);
  await page.fill('#question', QUESTION);
  await page.press('#question', 'Enter');
  await page.locator('.sources').first().waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('#question').disabled, null, { timeout: 120_000 });
  await page.evaluate(() => document.querySelectorAll('*').forEach((el) => { el.scrollTop = 0; }));
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'assets/screenshot.png' });
  await browser.close();
  console.log('Saved assets/screenshot.png');
} finally {
  server.kill();
}
