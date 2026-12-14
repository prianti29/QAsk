// Limits per visitor: questions per minute (ASK_PER_MINUTE) and wrong passwords.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

let server;
let base;

beforeAll(async () => {
  process.env.APP_PASSWORD = 'letmein';
  process.env.ASK_PER_MINUTE = '2';
  const { default: app } = await import('../../src/app.js');
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => {
  server?.close();
  delete process.env.APP_PASSWORD;
  delete process.env.ASK_PER_MINUTE;
});

const post = (route, password, body = {}) => fetch(`${base}${route}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-app-password': password },
  body: JSON.stringify(body),
});

describe('rate limits', () => {
  it('stops a visitor after ASK_PER_MINUTE questions, with a message the chat can show', async () => {
    // An empty question is refused (400) without calling the AI, but still counts
    expect((await post('/api/ask', 'letmein')).status).toBe(400);
    expect((await post('/api/ask', 'letmein')).status).toBe(400);
    const res = await post('/api/ask', 'letmein');
    expect(res.status).toBe(429);
    // One JSON line: the chat reads it as an error event
    const text = await res.text();
    expect(text.endsWith('\n')).toBe(true);
    expect(JSON.parse(text)).toEqual({ type: 'error', error: expect.stringMatching(/Too many questions/) });
  });

  it('counts AI-written example questions too', async () => {
    // The limit was used up above, so this is refused before any AI call
    expect((await post('/api/files/opencart-login.csv/examples', 'letmein')).status).toBe(429);
  });

  it('does not count questions against search', async () => {
    expect((await post('/api/search', 'letmein', { question: 'login' })).status).toBe(200);
  });

  it('blocks password guessing after 10 wrong passwords', async () => {
    for (let i = 0; i < 10; i++) {
      expect((await post('/api/search', 'wrong', { question: 'login' })).status).toBe(401);
    }
    const res = await post('/api/search', 'wrong', { question: 'login' });
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/Too many wrong passwords/);
  });
});
