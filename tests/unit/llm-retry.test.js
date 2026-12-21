// streamText when Gemini is busy: the whole answer starts again, then the lighter model is used.
// Gemini is faked, so no key or network is needed.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const calls = [];
let plan = []; // one entry per call: the pieces to stream, then optionally an error
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = {
      generateContentStream: async (req) => {
        calls.push(req.model);
        const step = plan.shift() ?? { pieces: ['ok'] };
        return (async function* () {
          for (const text of step.pieces) yield { text, candidates: [{ finishReason: null }] };
          if (step.error) throw new Error(step.error);
          yield { text: '', candidates: [{ finishReason: 'STOP' }] };
        })();
      },
    };
  },
}));

let streamText;
let rejectedFallback;
beforeAll(async () => {
  process.env.AI_PROVIDER = 'gemini';
  process.env.AI_MODEL = 'gemini-2.5-flash';
  process.env.GOOGLE_API_KEY = 'test-key';
  delete process.env.AI_FALLBACK_MODEL;
  vi.stubGlobal('setTimeout', (fn) => { fn(); return 0; }); // no real waiting between retries
  ({ streamText, rejectedFallback } = await import('../../src/llm.js'));
});
beforeEach(() => {
  calls.length = 0;
  plan = [];
});

const MAIN = 'gemini-2.5-flash';
const FALLBACK = 'gemini-3.1-flash-lite'; // the default in src/config.js
const BUSY = 'got status: UNAVAILABLE. {"error":{"code":503,"message":"This model is currently experiencing high demand."}}';

describe('streamText retries when the AI is busy', () => {
  it('starts the whole answer again after a mid-answer 503, and says so first', async () => {
    plan = [{ pieces: ['| ID |', ' TC_LF_'], error: BUSY }, { pieces: ['Full ', 'answer'] }];
    const shown = [];
    const retries = [];
    const result = await streamText({
      system: 's', messages: [{ role: 'user', content: 'q' }],
      onText: (t) => shown.push(t), onRetry: (r) => { retries.push(r); shown.length = 0; },
    });
    expect(result.text).toBe('Full answer');
    expect(shown.join('')).toBe('Full answer'); // the half-written start was dropped
    expect(retries).toHaveLength(1);
  });

  it('switches to the lighter model after two busy errors', async () => {
    plan = [{ pieces: [], error: BUSY }, { pieces: [], error: BUSY }, { pieces: ['done'] }];
    const result = await streamText({ system: 's', messages: [{ role: 'user', content: 'q' }] });
    expect(result.text).toBe('done');
    expect(calls).toEqual([MAIN, MAIN, FALLBACK]);
  });

  it('gives up after the last retry', async () => {
    plan = Array(5).fill({ pieces: [], error: BUSY });
    await expect(streamText({ system: 's', messages: [{ role: 'user', content: 'q' }] })).rejects.toThrow(/high demand/);
    expect(calls).toHaveLength(4);
  });

  it('does not retry other errors', async () => {
    plan = [{ pieces: [], error: 'API key not valid' }];
    await expect(streamText({ system: 's', messages: [{ role: 'user', content: 'q' }] })).rejects.toThrow(/API key/);
    expect(calls).toHaveLength(1);
  });
});

// The fallback model is only tried because the main one is busy, so its own failures are
// reported as "busy". These run last: a refused fallback stays switched off afterwards.
describe('streamText when the fallback model itself fails', () => {
  const GONE = '{"error":{"code":404,"message":"This model models/gemini-2.5-flash-lite is no longer available to new users.","status":"NOT_FOUND"}}';
  const ask = () => streamText({ system: 's', messages: [{ role: 'user', content: 'q' }] });
  let warn;
  beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });

  it('keeps the fallback after an error that is not about the model', async () => {
    plan = [{ pieces: [], error: BUSY }, { pieces: [], error: BUSY }, { pieces: [], error: 'got status: 500 Internal error' }, { pieces: ['done'] }];
    expect((await ask()).text).toBe('done');
    expect(calls).toEqual([MAIN, MAIN, FALLBACK, FALLBACK]);
    expect(rejectedFallback()).toBeNull();
  });

  it('reports busy, not a model error, when the provider no longer accepts the fallback', async () => {
    plan = [{ pieces: [], error: BUSY }, { pieces: [], error: BUSY }, { pieces: [], error: GONE }, { pieces: [], error: BUSY }];
    await expect(ask()).rejects.toThrow(/high demand/);
    expect(calls).toEqual([MAIN, MAIN, FALLBACK, MAIN]); // the main model gets the last try
    expect(rejectedFallback()).toBe(FALLBACK);
    expect(warn.mock.calls.join(' ')).toMatch(/AI_FALLBACK_MODEL/);
  });

  it('does not try a refused fallback again', async () => {
    plan = [{ pieces: [], error: BUSY }, { pieces: [], error: BUSY }, { pieces: ['done'] }];
    expect((await ask()).text).toBe('done');
    expect(calls).toEqual([MAIN, MAIN, MAIN]);
  });
});
