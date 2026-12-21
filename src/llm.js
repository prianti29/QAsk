// The only file that talks to the AI (Claude or Gemini, set by AI_PROVIDER in .env).
// Messages use one shape for both: [{ role: 'user' | 'assistant', content: 'text' }]
import { config } from './config.js';

// "effort" = how much the model thinks before answering.
// Claude has an effort setting; Gemini has a "thinking level". Same idea.
const GEMINI_THINKING = { low: 'LOW', medium: 'MEDIUM', high: 'HIGH' };
// Gemini counts thinking inside its output limit, so give it room on top of the answer.
const GEMINI_THINKING_ROOM = 4000;
// Busy servers (HTTP 429/503) are usually fine a little later. The free Gemini tier
// allows only ~15 requests a minute and says how long to wait ("retry in 53s").
// After two busy errors, Gemini switches to its lighter model (AI_FALLBACK_MODEL).
// If that model fails for its own reason, the main model is tried again.
const RETRIES = 3;
const MAX_WAIT_MS = 65_000;
const STREAM_MAX_WAIT_MS = 20_000; // a person is waiting for a streamed answer
const FALLBACK_AFTER = 2;

export const providerName = () => (config.aiProvider === 'gemini' ? 'Gemini' : 'Claude');
export const keyName = () => (config.aiProvider === 'gemini' ? 'GOOGLE_API_KEY' : 'ANTHROPIC_API_KEY');

// Clients are created on first use, so modules can be imported (e.g. by tests) without a key.
let claudeClient = null;
let geminiClient = null;
async function claude() {
  if (!claudeClient) {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    claudeClient = new Anthropic(); // reads ANTHROPIC_API_KEY from .env
  }
  return claudeClient;
}
async function gemini() {
  if (!geminiClient) {
    if (!process.env.GOOGLE_API_KEY) throw new Error('Could not resolve authentication method: GOOGLE_API_KEY is not set');
    const { GoogleGenAI } = await import('@google/genai');
    geminiClient = new GoogleGenAI({ apiKey: process.env.GOOGLE_API_KEY });
  }
  return geminiClient;
}

export const isBusyError = (err) => /\b(429|503|overloaded|high demand|UNAVAILABLE|RESOURCE_EXHAUSTED)\b/i.test(String(err?.message ?? err));
// The provider refused AI_FALLBACK_MODEL itself (retired or misspelled): it is not tried
// again until the server restarts, and the "busy" message says to update it.
let fallbackRejected = null;
export const rejectedFallback = () => fallbackRejected;
const isModelRejected = (err) => err?.status === 404 || /\b(404|NOT_FOUND|not found)\b/i.test(String(err?.message ?? err));
const fallbackModel = () => (config.aiFallbackModel && config.aiFallbackModel !== config.aiModel
  && config.aiFallbackModel !== fallbackRejected ? config.aiFallbackModel : null);
const modelFor = (attempt) => (attempt >= FALLBACK_AFTER && fallbackModel()) || config.aiModel;

// fn(model, attempt) runs again while the server is busy
async function withRetry(fn, maxWaitMs = MAX_WAIT_MS) {
  let busyError = null; // the latest busy error
  for (let attempt = 0; ; attempt++) {
    const model = modelFor(attempt);
    try {
      return await fn(model, attempt);
    } catch (thrown) {
      let err = thrown;
      // The fallback model failed for a reason of its own. It was only tried because the
      // main model is busy, so "busy" is what the caller hears, not the fallback's error.
      if (model !== config.aiModel && busyError && !isBusyError(err)) {
        // Gemini's message is JSON inside JSON: drop the escapes so the log line reads
        const why = String(thrown?.message ?? thrown).replace(/\\n|\\/g, ' ').replace(/\s+/g, ' ').slice(0, 300);
        console.warn(`  (fallback model "${model}" failed: check AI_FALLBACK_MODEL in your .env file. ${why})`);
        if (isModelRejected(thrown)) fallbackRejected = model;
        err = busyError;
      }
      if (attempt >= RETRIES || !isBusyError(err)) throw err;
      busyError = err;
      // Wait as long as the server asks, else 2 s, 4 s, 6 s
      const asked = String(err?.message ?? '').match(/retry(?:Delay"?\s*:\s*"| in )(\d+(?:\.\d+)?)s/i);
      const waitMs = asked ? Math.min(maxWaitMs, Number(asked[1]) * 1000 + 1000) : 2000 * (attempt + 1);
      if (waitMs > 5000) console.warn(`  (rate limit: waiting ${Math.round(waitMs / 1000)} s, then retrying)`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}

function geminiRequest(model, { system, messages, maxTokens, effort }) {
  return {
    model,
    contents: messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user', // Gemini calls the assistant "model"
      parts: [{ text: m.content }],
    })),
    config: {
      systemInstruction: system,
      maxOutputTokens: maxTokens + GEMINI_THINKING_ROOM,
      thinkingConfig: { thinkingLevel: GEMINI_THINKING[effort] ?? 'LOW' },
    },
  };
}

// Claude: the system prompt is the same in every request, so it is cached. Repeat
// requests within 5 minutes read it at a tenth of the price. (Prompts under ~512 tokens,
// like the follow-up rewrite prompt, are too short to cache: they are sent as normal.)
const claudeSystem = (system) => [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }];

const BLOCKED = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION']);

// Ask once and get the whole reply as text.
export async function complete({ system, messages, maxTokens = 1000, effort = 'low' }) {
  if (config.aiProvider === 'gemini') {
    const ai = await gemini();
    const res = await withRetry((model) => ai.models.generateContent(geminiRequest(model, { system, messages, maxTokens, effort })));
    return (res.text ?? '').trim();
  }
  const client = await claude();
  const msg = await withRetry((model) => client.beta.messages.create({
    model,
    max_tokens: maxTokens,
    output_config: { effort },
    // If the main model declines a request, the API retries on a fallback model automatically.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: claudeSystem(system),
    messages,
  }));
  return msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}

// Ask and receive the reply piece by piece: onText(piece) is called as words arrive.
// If the server gets busy, even mid-answer, the whole answer starts again: onRetry() is
// called first, so the caller can clear what was shown. Returns { text, refused }.
export async function streamText({ system, messages, maxTokens = 16000, effort = 'low', onText = () => {}, onRetry = () => {} }) {
  let text = '';
  return withRetry(async (model, attempt) => {
    if (attempt > 0) {
      text = '';
      onRetry({ attempt, model });
    }
    const add = (piece) => {
      text += piece;
      onText(piece);
    };

    if (config.aiProvider === 'gemini') {
      const ai = await gemini();
      const stream = await ai.models.generateContentStream(geminiRequest(model, { system, messages, maxTokens, effort }));
      let finish = null;
      for await (const chunk of stream) {
        if (chunk.text) add(chunk.text);
        finish = chunk.candidates?.[0]?.finishReason ?? finish;
      }
      return { text, refused: BLOCKED.has(finish) || (!text && finish == null) };
    }

    const client = await claude();
    const stream = client.beta.messages.stream({
      model,
      max_tokens: maxTokens,
      output_config: { effort },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: claudeSystem(system),
      messages,
    });
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') add(event.delta.text);
    }
    const final = await stream.finalMessage();
    return { text, refused: final.stop_reason === 'refusal' };
  }, STREAM_MAX_WAIT_MS);
}
