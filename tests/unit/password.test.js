// APP_PASSWORD: search and answers need the password; the page and examples don't.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

let server;
let base;

beforeAll(async () => {
  process.env.APP_PASSWORD = 'letmein';
  const { default: app } = await import('../../src/app.js');
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => {
  server?.close();
  delete process.env.APP_PASSWORD;
});

const searchWith = (password) => fetch(`${base}/api/search`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(password != null && { 'x-app-password': password }) },
  body: JSON.stringify({ question: 'login' }),
});

describe('APP_PASSWORD', () => {
  it('rejects search and ask without the password', async () => {
    expect((await searchWith()).status).toBe(401);
    const ask = await fetch(`${base}/api/ask`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: 'hi' }),
    });
    expect(ask.status).toBe(401);
  });

  it('rejects a wrong password', async () => {
    expect((await searchWith('nope')).status).toBe(401);
  });

  it('allows the right password', async () => {
    const res = await searchWith('letmein');
    expect(res.status).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
  });

  it('leaves the page and example questions open', async () => {
    expect((await fetch(`${base}/`)).status).toBe(200);
    expect((await fetch(`${base}/api/examples`)).status).toBe(200);
  });
});
